import { describe, expect, it } from "vitest";
import { callModels } from "../../supabase/functions/_shared/callModels";

const res = (status: number, body = "{}") => new Response(body, { status });

function fakeClock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms), advance: (ms: number) => (t += ms) };
}

const QUOTA = JSON.stringify({ error: { code: 429, details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } });
const PER_MINUTE = JSON.stringify({ error: { code: 429, details: [{ violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }] } });

describe("callModels", () => {
  it("a model whose daily quota is used up is not asked again: next model at once", async () => {
    const clock = fakeClock();
    const calls: string[] = [];
    const out = await callModels(["flash", "lite"], async (m) => (calls.push(m), m === "flash" ? res(429, QUOTA) : res(200)), clock);
    expect(out).toMatchObject({ kind: "ok", model: "lite" });
    expect(calls).toEqual(["flash", "lite"]);
    expect(clock.now()).toBe(0);
  });

  it("says quota when every model's daily quota is used up, busy if one was only busy", async () => {
    const all = await callModels(["flash", "lite"], async () => res(429, QUOTA), fakeClock());
    expect(all).toMatchObject({ kind: "fail", reason: "quota" });
    const mixed = await callModels(["flash", "lite"], async (m) => (m === "flash" ? res(429, PER_MINUTE) : res(429, QUOTA)), fakeClock());
    expect(mixed).toMatchObject({ kind: "fail", reason: "busy" });
  });

  it("a per-minute limit is still retried once", async () => {
    const calls: string[] = [];
    const answers = [res(429, PER_MINUTE), res(200)];
    const out = await callModels(["lite"], async (m) => (calls.push(m), answers.shift()!), fakeClock());
    expect(out.kind).toBe("ok");
    expect(calls).toEqual(["lite", "lite"]);
  });

  it("retries a busy model once, then answers", async () => {
    const clock = fakeClock();
    const calls: string[] = [];
    const answers = [res(503), res(200)];
    const out = await callModels(["lite", "flash"], async (m) => (calls.push(m), answers.shift()!), clock);
    expect(out.kind).toBe("ok");
    expect(calls).toEqual(["lite", "lite"]);
  });

  it("moves to the next model when one stays busy, and says busy if all are", async () => {
    const clock = fakeClock();
    const calls: string[] = [];
    const out = await callModels(["lite", "flash"], async (m) => (calls.push(m), res(503)), clock);
    expect(calls).toEqual(["lite", "lite", "flash", "flash"]);
    expect(out).toMatchObject({ kind: "fail", reason: "busy" });
  });

  it("a hung model goes straight to the next one", async () => {
    const clock = fakeClock();
    const calls: string[] = [];
    const out = await callModels(
      ["lite", "flash"],
      async (m, signal) => {
        calls.push(m);
        if (m === "lite") {
          clock.advance(20_000);
          await new Promise((_, reject) => {
            signal.addEventListener("abort", () => reject(new Error("abort")));
          });
        }
        return res(200);
      },
      { ...clock, attemptMs: 5 }
    );
    expect(calls).toEqual(["lite", "flash"]);
    expect(out.kind).toBe("ok");
  });

  it("a retired model (404) is skipped; a rejected key stops", async () => {
    const clock = fakeClock();
    const ok = await callModels(["old", "lite"], async (m) => (m === "old" ? res(404) : res(200)), clock);
    expect(ok).toMatchObject({ kind: "ok", model: "lite" });
    const calls: string[] = [];
    const key = await callModels(["a", "b"], async (m) => (calls.push(m), res(400, "API key not valid")), clock);
    expect(key).toMatchObject({ kind: "fail", reason: "key" });
    expect(calls).toEqual(["a"]);
  });

  it("stops within the time budget", async () => {
    const clock = fakeClock();
    const out = await callModels(
      ["a", "b", "c"],
      async () => {
        clock.advance(24_000);
        return res(503);
      },
      { ...clock, budgetMs: 50_000 }
    );
    expect(out).toMatchObject({ kind: "fail", reason: "busy" });
    expect(clock.now()).toBeLessThan(55_000);
  });
});
