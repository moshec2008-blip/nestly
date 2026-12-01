// Scan a receipt or bill photo with Gemini and return structured data.
// Only signed-in family members may call it; the Gemini key never leaves
// the server. Nothing is saved here: the app shows the result for review.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EXPENSE_CATEGORIES = ["סופר", "חשבונות", "דירה", "רכב", "בריאות", "ילדים", "ביגוד", "מתנות", "אחר"];
const MODELS = [Deno.env.get("GEMINI_MODEL"), "gemini-3.5-flash", "gemini-2.5-flash"].filter(Boolean) as string[];
const MAX_BYTES = 7_000_000;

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
          quantity: { type: "NUMBER" },
          price: { type: "NUMBER", description: "Line total in ILS" },
        },
        required: ["name", "quantity"],
      },
    },
  },
  required: ["isReceipt", "merchant", "total", "category", "items"],
};

const prompt = `You read Israeli receipts, invoices and household bills.
Return the merchant, the date, the final total in shekels, the best matching category,
and the purchased line items. Use short, everyday Hebrew product names a family would
write on a shopping list (no barcodes, no weights unless meaningful). Merge duplicate
lines and sum their quantities. Ignore discounts, deposits (פיקדון), bags and payment lines.
The photo may show only part of a long supermarket receipt: still return every
item you can read. If the final total is not visible, return the sum of the
visible line items. If the image is not a receipt or bill, set isReceipt to false.`;

// Fast answers: receipts need reading, not long reasoning.
function thinkingFor(model: string) {
  return model.startsWith("gemini-3") ? { thinkingLevel: "low" } : { thinkingBudget: 0 };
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

  let body: { image?: string; mimeType?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "input", message: "הבקשה לא תקינה." }, 400);
  }
  const image = (body.image ?? "").replace(/^data:[^,]+,/, "");
  const mimeType = body.mimeType ?? "image/jpeg";
  if (!image) return json({ error: "input", message: "לא צורפה תמונה." }, 400);
  if (image.length * 0.75 > MAX_BYTES) return json({ error: "input", message: "התמונה גדולה מדי." }, 413);
  if (!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(mimeType)) {
    return json({ error: "input", message: "אפשר לסרוק תמונה או PDF בלבד." }, 415);
  }

  // 3. Gemini.
  let lastError = "";
  const started = Date.now();
  for (const model of MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40_000);
    let response: Response;
    try {
      response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType, data: image } }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: schema,
            thinkingConfig: thinkingFor(model),
          },
        }),
        signal: controller.signal,
      }
    );
    } catch {
      clearTimeout(timer);
      console.log(`scan timeout model=${model} ms=${Date.now() - started}`);
      return json({ error: "timeout", message: "הסריקה לקחה יותר מדי זמן. נסו תמונה ברורה יותר, או חלק קטן יותר של הקבלה." }, 504);
    }
    clearTimeout(timer);
    console.log(`scan model=${model} status=${response.status} ms=${Date.now() - started}`);

    if (response.status === 404 || response.status === 400) {
      const detail = await response.text();
      console.log(`scan model=${model} rejected: ${detail.slice(0, 200)}`);
      if (response.status === 400 && /api key/i.test(detail)) {
        return json({ error: "provider", message: "מפתח הסריקה לא תקין. צריך לבדוק אותו בהגדרות." }, 502);
      }
      lastError = `model ${model}: ${response.status}`;
      continue;
    }

    if (!response.ok) {
      const status = response.status;
      return json(
        {
          error: "provider",
          message:
            status === 429
              ? "יותר מדי סריקות ברצף. נסו שוב בעוד דקה."
              : status === 400 || status === 403
                ? "מפתח הסריקה לא תקין. צריך לבדוק אותו בהגדרות."
                : "הסריקה לא הצליחה. נסו שוב.",
        },
        502
      );
    }

    const result = await response.json();
    const parts: Array<{ text?: string; thought?: boolean }> = result?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.filter((part) => !part.thought && part.text).map((part) => part.text).pop() ?? "";
    try {
      const parsed = JSON.parse(text);
      return json({ ok: true, model, analysis: parsed });
    } catch {
      return json({ error: "provider", message: "לא הצלחנו לקרוא את הקבלה. נסו צילום ברור יותר." }, 502);
    }
  }

  return json({ error: "provider", message: "שירות הסריקה לא זמין כרגע.", detail: lastError }, 502);
});
