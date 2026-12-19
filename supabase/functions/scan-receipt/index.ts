// Scan a receipt or bill photo with Gemini and return structured data.
// Only signed-in family members may call it; the Gemini key never leaves
// the server. Nothing is saved here: the app shows the result for review.
import { aiLimitMessage } from "../_shared/aiLimit.ts";
import { callModels } from "../_shared/callModels.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EXPENSE_CATEGORIES = ["סופר", "חשבונות", "דירה", "רכב", "בריאות", "ילדים", "ביגוד", "מתנות", "אחר"];
// Lighter models first: reading a receipt does not need a large model, and
// they answer in seconds. The 2.5 / 3-lite names were retired (404) and only cost time.
const MODELS = [
  Deno.env.get("GEMINI_MODEL"),
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
].filter(Boolean) as string[];
const MAX_BYTES = 9_000_000;
const DEPARTMENTS = [
  "ירקות ופירות", "לחם ומאפים", "מוצרי חלב וביצים", "בשר עוף ודגים", "יבשים", "קפואים",
  "שתייה", "חטיפים ומתוקים", "ניקיון", "טיפוח ותינוקות", "אחר",
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

const schema = {
  type: "OBJECT",
  properties: {
    isReceipt: { type: "BOOLEAN", description: "true if the image is a receipt, invoice or bill" },
    merchant: { type: "STRING", description: "Store or supplier name, in Hebrew if printed in Hebrew" },
    date: { type: "STRING", description: "Purchase or bill date as YYYY-MM-DD, empty if unknown" },
    total: { type: "NUMBER", description: "Final total paid in ILS" },
    category: { type: "STRING", enum: EXPENSE_CATEGORIES },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING", description: "Short everyday product name in Hebrew, e.g. חלב 3%" },
          quantity: { type: "NUMBER", description: "Count, or weight in kg for items sold by weight" },
          unit: { type: "STRING", enum: ["unit", "kg"], description: "kg when the line is sold by weight" },
          price: { type: "NUMBER", description: "Line total in ILS" },
          department: { type: "STRING", enum: DEPARTMENTS, description: "Supermarket department" },
        },
        required: ["name", "quantity"],
      },
    },
  },
  required: ["isReceipt", "merchant", "total", "category", "items"],
};

const prompt = `You read Israeli receipts, invoices and household bills.
Return the merchant, the date, the final total in shekels, the best matching category,
and the purchased line items. The category "רכב" covers all transport: fuel, parking,
car insurance, test and repairs, and also public transport, Rav-Kav (רב־קו), trains and taxis.
Use short, everyday Hebrew product names a family would
write on a shopping list (no barcodes, no weights unless meaningful). Merge duplicate
lines and sum their quantities. Put every item in its supermarket department
(dairy and eggs, fruit and vegetables, frozen, dry goods, etc.). For items sold by
weight (produce, meat, fish), set unit to "kg" and quantity to the weight in kg.
price is the line total actually paid. Ignore discounts, deposits (פיקדון), bags and payment lines.
The photo may show only part of a long supermarket receipt: still return every
item you can read. If the final total is not visible, return the sum of the
visible line items. If the image is not a receipt or bill, set isReceipt to false.`;

// A handwritten or printed shopping list (or a screenshot of one) instead of a receipt.
const listPrompt = `You read a shopping list from a photo or screenshot: handwriting, a printed note
or a chat message, usually in Hebrew. Return every product on it as a separate item with a short,
everyday Hebrew name a family would write on a shopping list. quantity is the count written next to
it (1 when none); for produce, meat or fish written with kg set unit to "kg" and quantity to the weight.
Put each item in its supermarket department. Ignore headings, names, dates, crossed-out lines,
and anything that is not a product. Never invent products that are not written.`;
const listSchema = {
  type: "OBJECT",
  properties: { items: schema.properties.items },
  required: ["items"],
};

// Fast answers: receipts need reading, not long reasoning.
function thinkingFor(model: string) {
  return model.startsWith("gemini-3") ? { thinkingLevel: "minimal" } : { thinkingBudget: 0 };
}

type Item = { name: string; quantity: number; price?: number; department?: string; unit?: string };

/** Merge lines with the same product name (overlapping photos, repeated scans). */
function mergeItems(items: Item[]): Item[] {
  const byName = new Map<string, Item>();
  for (const item of items ?? []) {
    const name = (item.name ?? "").trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.replace(/["'״׳.,-]/g, "").toLowerCase();
    const existing = byName.get(key);
    const byWeight = item.unit === "kg";
    const quantity = byWeight
      ? Math.max(0.01, Math.round((Number(item.quantity) || 1) * 1000) / 1000)
      : Math.max(1, Math.round(Number(item.quantity) || 1));
    if (existing) {
      existing.quantity += quantity;
      if (item.price) existing.price = Math.round(((existing.price ?? 0) + item.price) * 100) / 100;
    } else {
      byName.set(key, { name, quantity, price: item.price, department: item.department, unit: byWeight ? "kg" : "unit" });
    }
  }
  return Array.from(byName.values());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  // 1. Only signed-in members of a family.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) return json({ error: "auth", message: "צריך להתחבר כדי לסרוק." }, 401);

  const { count } = await supabase
    .from("family_members")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userData.user.id);
  if (!count) return json({ error: "auth", message: "החשבון לא משויך למשפחה." }, 403);

  // 2. Input.
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "setup", message: "הסריקה עוד לא הוגדרה בשרת." }, 503);

  let body: { mode?: string; image?: string; mimeType?: string; images?: Array<{ data?: string; mimeType?: string }> };
  try {
    body = await req.json();
  } catch {
    return json({ error: "input", message: "הבקשה לא תקינה." }, 400);
  }
  // One receipt may arrive as several photos (top, middle, bottom).
  const images = (body.images ?? (body.image ? [{ data: body.image, mimeType: body.mimeType }] : []))
    .slice(0, 6)
    .map((item) => ({
      data: (item.data ?? "").replace(/^data:[^,]+,/, ""),
      mimeType: item.mimeType ?? "image/jpeg",
    }))
    .filter((item) => item.data);
  if (images.length === 0) return json({ error: "input", message: "לא צורפה תמונה." }, 400);
  const totalBytes = images.reduce((sum, item) => sum + item.data.length * 0.75, 0);
  if (totalBytes > MAX_BYTES) return json({ error: "input", message: "התמונות גדולות מדי." }, 413);
  if (images.some((item) => !/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(item.mimeType))) {
    return json({ error: "input", message: "אפשר לסרוק תמונה או PDF בלבד." }, 415);
  }

  const listMode = body.mode === "list";

  // 3. The family's daily limit on automatic reading.
  const limitMessage = await aiLimitMessage(supabase, "קבלות");
  if (limitMessage) return json({ error: "family-limit", message: limitMessage }, 429);

  // 4. Gemini (see callModels: retries a busy model once, then the next one, within ~50s).
  const started = Date.now();
  const outcome = await callModels(MODELS, (model, signal) =>
    fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: listMode ? (images.length > 1 ? `${listPrompt}\n\nThese photos are consecutive parts of ONE list: return one combined list.` : listPrompt) : images.length > 1 ? `${prompt}\n\nThese ${images.length} photos are consecutive parts of ONE long receipt, in order from top to bottom. Consecutive photos OVERLAP: a line that appears at the bottom of one photo and again at the top of the next is the SAME line - count it once. Return one combined receipt; the final total and the date are usually in the last photo.` : prompt },
                ...images.map((item) => ({ inlineData: { mimeType: item.mimeType, data: item.data } })),
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: listMode ? listSchema : schema,
            thinkingConfig: thinkingFor(model),
          },
        }),
        signal,
      }
    ), { log: (line) => console.log(line) });

  if (outcome.kind === "fail") {
    const message: Record<string, string> = {
      quota: "הקריאה האוטומטית הגיעה למכסה היומית שלה. אפשר למלא את הפרטים בעצמכם עכשיו, והיא תחזור לפעול מחר.",
      busy: "שירות קריאת הקבלות עמוס כרגע. נסו שוב בעוד דקה.",
      timeout: "שירות קריאת הקבלות לא ענה בזמן. נסו שוב בעוד רגע.",
      network: "לא הצלחנו להגיע לשירות קריאת הקבלות. נסו שוב בעוד רגע.",
      unavailable: "שירות קריאת הקבלות לא זמין כרגע.",
      key: "מפתח הסריקה לא תקין. צריך לבדוק אותו בהגדרות.",
    };
    return json(
      { error: outcome.reason, message: message[outcome.reason], detail: outcome.detail },
      outcome.reason === "timeout" ? 504 : outcome.reason === "quota" ? 429 : outcome.reason === "busy" ? 503 : 502
    );
  }
  const { model, response } = outcome;

  try {
    const result = await response.json();
    const parts: Array<{ text?: string; thought?: boolean }> = result?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.filter((part) => !part.thought && part.text).map((part) => part.text).pop() ?? "";
    const parsed = JSON.parse(text);
    parsed.items = mergeItems(parsed.items);
    return json({ ok: true, model, ms: Date.now() - started, analysis: parsed });
  } catch {
    console.log(`scan unreadable answer model=${model}`);
    return json({ error: "provider", message: "לא הצלחנו לקרוא את הקבלה. נסו צילום ברור יותר." }, 502);
  }
});
