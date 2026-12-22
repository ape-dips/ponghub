import { describe, expect, it, vi } from "vitest";
import { InMemoryRedisClient } from "@/lib/server/redis-client";
import { KvStorage } from "@/lib/server/storage";
import { AccountStorage } from "@/lib/server/accounts/storage";
import { lockForDeletion, releaseDeletionLock, runDeletion } from "@/lib/server/accounts/deletionLock";

// The account lock while an account is deleted (#448): taken in Better Auth's
// beforeDelete, released in afterDelete, and by the request's end when Better
// Auth's delete fails in between and afterDelete never runs.

vi.mock("@/lib/server/redis", () => ({ kvDebug: vi.fn(), kvDebugEnabled: () => false }));

/** Another account write, giving up after 50ms: what it answers says whether the lock is free. */
const anotherWrite = (client: InMemoryRedisClient) =>
  new KvStorage(client, { namespace: "auth:", waitMs: 50 }).withWriteLock(async () => "written");

describe("deletionLock", () => {
  it("holds the account lock from beforeDelete until afterDelete releases it", async () => {
    const client = new InMemoryRedisClient();

    await runDeletion(async () => {
      await lockForDeletion();
      await expect(anotherWrite(client)).rejects.toMatchObject({ status: 503 });
      await releaseDeletionLock();
      await expect(anotherWrite(client)).resolves.toBe("written");
    }, new AccountStorage(client));
  });

  it("releases the lock when the delete fails between beforeDelete and afterDelete", async () => {
    const client = new InMemoryRedisClient();

    const deleting = runDeletion(async () => {
      await lockForDeletion();
      throw new Error("Postgres went away");
    }, new AccountStorage(client));

    await expect(deleting).rejects.toThrow("Postgres went away");
    await expect(anotherWrite(client)).resolves.toBe("written");
  });

  it("releases the lock when beforeDelete refuses and the request answers", async () => {
    const client = new InMemoryRedisClient();

    const answer = await runDeletion(async () => {
      await lockForDeletion();
      return 409;
    }, new AccountStorage(client));

    expect(answer).toBe(409);
    await expect(anotherWrite(client)).resolves.toBe("written");
  });

  it("lets saves through the storage that holds the lock", async () => {
    const client = new InMemoryRedisClient();

    await runDeletion(async () => {
      const storage = await lockForDeletion();
      await expect(storage.withWriteLock(async () => "nested")).resolves.toBe("nested");
    }, new AccountStorage(client));
  });

  it("refuses outside a delete-user request", async () => {
    await expect(lockForDeletion()).rejects.toThrow("Deleting an account outside POST /backend/auth/delete-user");
  });
});
