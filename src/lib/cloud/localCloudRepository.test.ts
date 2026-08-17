import { beforeEach, describe, expect, it } from "vitest";
import { localCloudRepository } from "@/lib/cloud/localCloudRepository";
import { demoStorageScope, setActiveStorageUserScope } from "@/utils/storage";

describe("localCloudRepository", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setActiveStorageUserScope("family-a");
  });

  it("keeps cloud foundation data scoped to the active family space", async () => {
    const firstLogin = await localCloudRepository.bootstrapIdentity({
      userId: "user-1",
      email: "user@example.com",
      name: "Avi",
    });

    expect(firstLogin.isFirstLogin).toBe(true);

    await localCloudRepository.upsertRecord({
      familySpaceId: firstLogin.familySpace.id,
      kind: "task",
      recordId: "task-1",
      data: { title: "Task one" },
    });

    setActiveStorageUserScope("family-b");

    const secondLogin = await localCloudRepository.bootstrapIdentity({
      userId: "user-2",
      email: "user2@example.com",
      name: "Maya",
    });

    const records = await localCloudRepository.listRecords({
      familySpaceId: secondLogin.familySpace.id,
      kind: "task",
    });

    expect(records).toEqual([]);
  });

  it("does not migrate cloud foundation data into the demo scope", async () => {
    const firstLogin = await localCloudRepository.bootstrapIdentity({
      userId: "user-1",
      email: "user@example.com",
      name: "Avi",
    });

    setActiveStorageUserScope(demoStorageScope);

    const records = await localCloudRepository.listRecords({
      familySpaceId: firstLogin.familySpace.id,
      kind: "task",
    });

    expect(records).toEqual([]);
  });
});
