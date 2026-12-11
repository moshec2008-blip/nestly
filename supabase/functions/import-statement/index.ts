// Read a bank or credit-card statement (photo, PDF, or spreadsheet text) and
// return its transactions for the family to review. Nothing is saved here.
import { createClient } from "npm:@supabase/supabase-js@2";
import { aiLimitMessage } from "../_shared/aiLimit.ts";
import { callModels } from "../_shared/callModels.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CATEGORIES = [
  "סופר", "חשבונות", "דירה", "הלוואות", "רכב", "בריאות", "ילדים", "ביגוד", "מתנות", "אחר",
  "משכורת", "קצבה", "החזר", "מתנה",
];

// The 2.5 / 3-lite names were retired (404) and only cost time.
const MODELS = [
  Deno.env.get("GEMINI_MODEL"),
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
].filter(Boolean) as string[];

const MAX_BYTES = 9_000_000;
const MAX_TEXT = 200_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const schema = {
  type: "OBJECT",
  properties: {
    isStatement: { type: "BOOLEAN", description: "true if this is a bank or credit-card statement" },
    source: { type: "STRING", description: "Bank or card name, e.g. בנק הפועלים, ויזה כאל, ישראכרט" },
    transactions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          date: { type: "STRING", description: "YYYY-MM-DD" },
          description: { type: "STRING", description: "Short readable Hebrew description of the merchant or payee" },
          amount: { type: "NUMBER", description: "Positive amount in ILS" },
          direction: { type: "STRING", enum: ["in", "out"], description: "in = money received, out = money paid" },
          category: { type: "STRING", enum: CATEGORIES },
          isCardTotal: {
            type: "BOOLEAN",
            description: "true for a bank line that is the monthly total charge of a credit card",
          },
          installmentIndex: { type: "NUMBER", description: "For an installment payment (תשלום 2 מתוך 6): which payment, e.g. 2" },
          installmentCount: { type: "NUMBER", description: "For an installment payment: how many payments in all, e.g. 6" },
        },
        required: ["date", "description", "amount", "direction", "category"],
      },
    },
  },
  required: ["isStatement", "transactions"],
};

const prompt = `You read Israeli bank account statements and credit-card statements (Hebrew).
Return every transaction line: its date (YYYY-MM-DD), a short readable description of
the merchant or payee in Hebrew, the amount in shekels as a positive number, and the
direction: "out" for money paid (debit/חובה/charge), "in" for money received
(credit/זכות, salary, refunds, transfers in). Pick the best category: expenses use
סופר, חשבונות (electricity, water, arnona, phone, internet, insurance), דירה (rent,
building fees), הלוואות (mortgage and loan repayments), רכב (all transport: fuel, parking, car insurance, test,
repairs, public transport, Rav-Kav/רב־קו, trains, taxis), בריאות, ילדים (school, kindergarten),
ביגוד, מתנות, אחר; income uses משכורת, קצבה (national insurance), החזר, מתנה, אחר.
On a BANK statement, a line that is the monthly total charge of a credit card (e.g.
"ישראכרט", "כאל", "מקס", "לאומי קארד" with one large amount) must have isCardTotal = true,
because the card's own purchases are imported separately.
On a card statement, a purchase paid in installments (תשלומים, "תשלום 2 מתוך 6"): the
amount is THIS month's charge (סכום החיוב), not the whole purchase, and set
installmentIndex and installmentCount. Ignore running balances,
opening/closing balance rows, headers and totals rows. If this is not a statement,
set isStatement to false and return no transactions.`;

// A family's own list of one trip's expenses (photo, screenshot, PDF): amounts stay in their own currency.
const tripSchema = {
  type: "OBJECT",
  properties: {
    isList: { type: "BOOLEAN", description: "true if this is a list, table or note of expenses" },
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          description: { type: "STRING", description: "Short Hebrew description, as written" },
          amount: { type: "NUMBER", description: "Amount as written, in its own currency (not converted); negative for a credit or refund" },
          credit: { type: "BOOLEAN", description: "true for a credit, refund or money returned (זיכוי, החזר, a minus sign)" },
          currency: { type: "STRING", description: "ISO 4217 code if the line or column shows one (ILS, USD, EUR, GBP…); empty if none" },
          date: { type: "STRING", description: "YYYY-MM-DD if written; empty if none" },
          tripCategory: { type: "STRING", enum: ["טיסות", "לינה", "תחבורה", "אוכל", "אטרקציות", "אחר"] },
          notes: { type: "STRING", description: "Who or what it was for, if written (e.g. names); empty if none" },
        },
        required: ["description", "amount", "tripCategory"],
      },
    },
  },
  required: ["isList", "lines"],
};

const tripPrompt = `You read a family's own list of expenses for one trip (Hebrew or English): a photo or
screenshot of a spreadsheet, a printed or handwritten list. Return every expense line: a short
description as written (in Hebrew if written in Hebrew), the amount exactly as
written in its own currency (never convert currencies); a credit or refund (זיכוי, החזר, minus sign or
brackets) keeps its minus sign and has credit = true; and the currency as an ISO 4217 code when
the line, its column or the list shows one (₪/ש"ח/שקל = ILS, $/דולר = USD, €/אירו/יורו = EUR,
£/פאונד/לירה שטרלינג = GBP, and so on); leave it empty when none is shown. The date as YYYY-MM-DD only
when written (dates are written day/month/year). The type: טיסות (flights), לינה (hotels, apartments),
תחבורה (taxis, trains, car rental, fuel, parking), אוכל (restaurants, groceries), אטרקציות (tickets,
museums, tours), otherwise אחר. Notes: names or who it was for, if written. Ignore headings, totals and
subtotal rows. If this is not a list of expenses, set isList to false and return no lines.`;

function thinkingFor(model: string) {
  return model.startsWith("gemini-3") ? { thinkingLevel: "minimal" } : { thinkingBudget: 0 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData } = await supabase.auth.getUser(token);
  if (!userData?.user) return json({ error: "auth", message: "צריך להתחבר כדי לייבא." }, 401);
  const { count } = await supabase
    .from("family_members")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userData.user.id);
  if (!count) return json({ error: "auth", message: "החשבון לא משויך למשפחה." }, 403);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "setup", message: "הייבוא עוד לא הוגדר בשרת." }, 503);

  let body: { text?: string; kind?: string; files?: Array<{ data?: string; mimeType?: string }> };
  try {
    body = await req.json();
  } catch {
    return json({ error: "input", message: "הבקשה לא תקינה." }, 400);
  }

  const files = (body.files ?? [])
    .slice(0, 6)
    .map((file) => ({ data: (file.data ?? "").replace(/^data:[^,]+,/, ""), mimeType: file.mimeType ?? "" }))
    .filter((file) => file.data && /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(file.mimeType));
  const text = (body.text ?? "").slice(0, MAX_TEXT);
  if (files.length === 0 && !text.trim()) {
    return json({ error: "input", message: "לא צורף קובץ שאפשר לקרוא." }, 400);
  }
  if (files.reduce((sum, file) => sum + file.data.length * 0.75, 0) > MAX_BYTES) {
    return json({ error: "input", message: "הקובץ גדול מדי. נסו לייבא חודש אחד בכל פעם." }, 413);
  }

  // The family's daily limit on automatic reading.
  const limitMessage = await aiLimitMessage(supabase, "תדפיסים");
  if (limitMessage) return json({ error: "family-limit", message: limitMessage }, 429);

  const trip = body.kind === "trip";
  const parts: unknown[] = [{ text: trip ? tripPrompt : prompt }];
  if (text.trim()) parts.push({ text: `Statement exported as a spreadsheet (one row per line, cells separated by " | "):\n${text}` });
  for (const file of files) parts.push({ inlineData: { mimeType: file.mimeType, data: file.data } });

  // Long statements take time: a longer budget than a receipt (see callModels for the retry rules).
  const outcome = await callModels(
    MODELS,
    (model, signal) =>
      fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: trip ? tripSchema : schema,
            thinkingConfig: thinkingFor(model),
          },
        }),
        signal,
      }),
    { budgetMs: 110_000, attemptMs: 80_000, log: (line) => console.log(line.replace(/^scan/, "statement")) }
  );

  if (outcome.kind === "fail") {
    const message: Record<string, string> = {
      quota: "הקריאה האוטומטית הגיעה למכסה היומית שלה. אפשר לנסות שוב מחר.",
      busy: "שירות הקריאה עמוס כרגע. נסו שוב בעוד דקה.",
      timeout: "הקריאה לקחה יותר מדי זמן. נסו חודש אחד בכל פעם.",
      network: "לא הצלחנו להגיע לשירות הקריאה. נסו שוב בעוד רגע.",
      unavailable: "שירות הקריאה לא זמין כרגע.",
      key: "מפתח הבינה המלאכותית לא תקין.",
    };
    return json(
      { error: "provider", reason: outcome.reason, message: message[outcome.reason], detail: outcome.detail },
      outcome.reason === "timeout" ? 504 : outcome.reason === "quota" ? 429 : 502
    );
  }
  const { model, response } = outcome;

  const result = await response.json();
  const answer: Array<{ text?: string; thought?: boolean }> = result?.candidates?.[0]?.content?.parts ?? [];
  const raw = answer.filter((part) => !part.thought && part.text).map((part) => part.text).pop() ?? "";
  try {
    const parsed = JSON.parse(raw);
    if (trip) {
      parsed.lines = (parsed.lines ?? [])
        .filter((line: { amount?: number }) => Number(line.amount) !== 0 && Number.isFinite(Number(line.amount)))
        .map((line: { currency?: string; date?: string }) => ({
          ...line,
          currency: /^[A-Z]{3}$/.test(line.currency ?? "") ? line.currency : "",
          date: /^\d{4}-\d{2}-\d{2}$/.test(line.date ?? "") ? line.date : "",
        }));
      return json({ ok: true, model, analysis: parsed });
    }
    parsed.transactions = (parsed.transactions ?? []).filter(
      (t: { amount?: number; date?: string }) => Number(t.amount) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date ?? "")
    );
    return json({ ok: true, model, analysis: parsed });
  } catch {
    return json({ error: "provider", message: "לא הצלחנו לקרוא את התדפיס. נסו קובץ אחר." }, 502);
  }
});
