// Today's exchange rates to the shekel, for expenses paid abroad.
// Bank of Israel's representative rates first (the rate Israelis know);
// currencies it does not publish come from the ECB (via Frankfurter).
// Public data, no user data is sent or read. Cached for an hour.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

type Rates = Record<string, number>;
let cache: { at: number; body: { rates: Rates; date: string; sources: string[] } } | null = null;

async function fromBankOfIsrael(): Promise<{ rates: Rates; date: string } | null> {
  try {
    const response = await fetch("https://boi.org.il/PublicApi/GetExchangeRates", { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const data = await response.json();
    const rates: Rates = {};
    let date = "";
    for (const row of data?.exchangeRates ?? []) {
      const rate = Number(row.currentExchangeRate) / (Number(row.unit) || 1);
      if (typeof row.key === "string" && rate > 0) rates[row.key] = rate;
      if (typeof row.lastUpdate === "string") date = row.lastUpdate.slice(0, 10);
    }
    return Object.keys(rates).length ? { rates, date } : null;
  } catch {
    return null;
  }
}

async function fromEcb(): Promise<{ rates: Rates; date: string } | null> {
  try {
    const response = await fetch("https://api.frankfurter.dev/v1/latest?base=ILS", { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const data = await response.json();
    const rates: Rates = {};
    for (const [code, perShekel] of Object.entries(data?.rates ?? {})) {
      const value = Number(perShekel);
      if (value > 0) rates[code] = 1 / value;
    }
    return { rates, date: String(data?.date ?? "") };
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (!cache || Date.now() - cache.at > 3_600_000) {
    const [boi, ecb] = await Promise.all([fromBankOfIsrael(), fromEcb()]);
    if (boi || ecb) {
      cache = {
        at: Date.now(),
        body: {
          // Bank of Israel wins where both have a rate.
          rates: { ...(ecb?.rates ?? {}), ...(boi?.rates ?? {}) },
          date: boi?.date || ecb?.date || "",
          sources: [boi ? "בנק ישראל" : "", ecb ? "הבנק המרכזי האירופי" : ""].filter(Boolean),
        },
      };
    }
  }
  if (!cache) {
    return new Response(JSON.stringify({ error: "unavailable" }), { status: 503, headers: { ...CORS, "Content-Type": "application/json" } });
  }
  return new Response(JSON.stringify(cache.body), {
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
  });
});
