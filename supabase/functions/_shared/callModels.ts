// Ask the AI models in order until one answers, within a time budget.
// - "busy" (429 / 5xx): wait a moment and ask the same model once more, then the next model.
// - "quota" (429 because the model's free daily quota is used up): next model at once, no retry;
//   asking again before the daily reset only wastes time.
// - No answer in time: go straight to the next model (a hung model rarely recovers quickly).
// - Unknown or retired model (404, or 400 that is not about the key): next model.
// - The key itself is rejected: stop, no other model will do better.
// No imports, so the same file is tested in vitest.

export type FailReason = "quota" | "busy" | "timeout" | "unavailable" | "key" | "network";
export type Outcome =
  | { kind: "ok"; model: string; response: Response }
  | { kind: "fail"; reason: FailReason; detail: string };

type Options = {
  budgetMs?: number;
  attemptMs?: number;
  retryDelayMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
};

export async function callModels(
  models: string[],
  call: (model: string, signal: AbortSignal) => Promise<Response>,
  {
    budgetMs = 50_000,
    attemptMs = 20_000,
    retryDelayMs = 1_200,
    now = Date.now,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log = () => {},
  }: Options = {}
): Promise<Outcome> {
  const started = now();
  let reason: FailReason = "unavailable";
  let detail = "";

  for (const model of Array.from(new Set(models))) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = budgetMs - (now() - started);
      if (remaining < 4_000) return { kind: "fail", reason, detail };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(attemptMs, remaining));
      let response: Response;
      try {
        response = await call(model, controller.signal);
      } catch {
        const aborted = controller.signal.aborted;
        clearTimeout(timer);
        reason = aborted ? "timeout" : "network";
        detail = `${model}: ${reason}`;
        log(`scan ${reason} model=${model} ms=${now() - started}`);
        break;
      }
      clearTimeout(timer);
      log(`scan model=${model} status=${response.status} ms=${now() - started}`);

      if (response.ok) return { kind: "ok", model, response };

      if (response.status === 429) {
        const text = await response.text().catch(() => "");
        if (/PerDay/i.test(text)) {
          log(`scan daily quota used up model=${model}`);
          // A model that was only busy may answer in a minute: that is the more useful thing to say.
          if (reason !== "busy") reason = "quota";
          detail = detail || `${model}: daily quota`;
          break;
        }
      }
      if (response.status === 429 || response.status >= 500) {
        if (!response.bodyUsed) await response.body?.cancel().catch(() => {});
        reason = "busy";
        detail = `${model}: ${response.status}`;
        if (attempt === 0) {
          await sleep(retryDelayMs);
          continue;
        }
        break;
      }

      const text = await response.text().catch(() => "");
      if (response.status === 403 || /api key/i.test(text)) {
        log(`scan key rejected model=${model}`);
        return { kind: "fail", reason: "key", detail: `${model}: ${response.status}` };
      }
      log(`scan model=${model} rejected: ${text.slice(0, 160)}`);
      // Keep a more telling reason (busy / timeout) from an earlier model.
      if (!detail) reason = "unavailable";
      detail = detail || `${model}: ${response.status}`;
      break;
    }
  }
  return { kind: "fail", reason, detail };
}
