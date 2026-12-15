import { describe, expect, it } from "vitest";
import type { E2EEState } from "@/lib/e2ee/familyKeys";
import { privacyAnswers, privacyLine } from "@/components/simple/privacy";

const off = { kind: "off" } as E2EEState;
const done = { kind: "ready", deviceId: "d1", row: { phase: "done" } } as unknown as E2EEState;
const copying = { kind: "ready", deviceId: "d1", row: { phase: "copying" } } as unknown as E2EEState;

describe("privacy line and answers", () => {
  it("never says encrypted unless encryption is really done", () => {
    expect(privacyLine(off, false)).not.toMatch(/מוצפ/);
    expect(privacyLine(copying, false)).not.toMatch(/מוצפ/);
    expect(privacyLine(done, false)).toMatch(/מוצפנים/);
  });

  it("asks a question in demo mode", () => {
    expect(privacyLine(done, true)).toBe("מי רואה את המידע שלכם?");
  });

  it("gives three answers, honest about the server when not encrypted", () => {
    const plain = privacyAnswers(off);
    expect(plain).toHaveLength(3);
    expect(plain[1].answer).toMatch(/מי שמנהל את השרת יכול לקרוא/);
    expect(privacyAnswers(done)[1].answer).toMatch(/לא יכול לקרוא/);
    expect(privacyAnswers(done)[2].answer).toMatch(/קוד השחזור/);
  });
});
