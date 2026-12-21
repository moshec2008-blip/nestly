import { describe, expect, it } from "vitest";
import { RELOCK_AFTER_MS, shouldRelock } from "@/lib/appLock";

describe("app lock timing", () => {
  it("locks again only after being away long enough", () => {
    expect(shouldRelock(null, 1000)).toBe(false);
    expect(shouldRelock(1000, 1000 + RELOCK_AFTER_MS - 1)).toBe(false);
    expect(shouldRelock(1000, 1000 + RELOCK_AFTER_MS)).toBe(true);
  });
});
