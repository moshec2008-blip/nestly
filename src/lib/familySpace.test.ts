import { beforeEach, describe, expect, it } from "vitest";
import { ensureDefaultFamilySpace, getActiveFamilySpace } from "@/lib/familySpace";
import { setActiveStorageUserScope } from "@/utils/storage";

describe("familySpace", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("keeps family spaces isolated by the active storage scope", () => {
    setActiveStorageUserScope("family-a");
    const firstSpace = ensureDefaultFamilySpace("account-a", "Avi");

    setActiveStorageUserScope("family-b");
    const secondSpace = ensureDefaultFamilySpace("account-b", "Maya");

    expect(firstSpace?.id).not.toBe(secondSpace?.id);
    expect(getActiveFamilySpace()?.id).toBe(secondSpace?.id);
  });
});
