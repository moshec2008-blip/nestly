import { describe, expect, it } from "vitest";
import { aiLimitMessage } from "../../supabase/functions/_shared/aiLimit";

const client = (data: unknown, error: { message: string } | null = null) => ({
  rpc: async () => ({ data, error }),
});

describe("aiLimitMessage", () => {
  it("lets the reading go ahead while the family is under its daily limit", async () => {
    expect(await aiLimitMessage(client([{ ok: true, used_today: 3, day_limit: 30 }]), "קבלות")).toBeNull();
  });

  it("explains the limit in Hebrew once the family has used today's readings", async () => {
    const message = await aiLimitMessage(client([{ ok: false, used_today: 30, day_limit: 30 }]), "קבלות");
    expect(message).toContain("30");
    expect(message).toContain("קבלות");
    expect(message).toContain("מחר");
  });

  it("does not block scanning when the limit cannot be checked", async () => {
    expect(await aiLimitMessage(client(null, { message: "function does not exist" }), "תדפיסים")).toBeNull();
  });
});
