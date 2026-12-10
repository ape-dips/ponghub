import { describe, expect, it, vi } from "vitest";
import { InMemoryRedisClient } from "@/lib/server/redis-client";
import { KvStorage } from "@/lib/server/storage";
import { ServiceUnavailableError } from "@/lib/server/errors";

// KvStorage gets an InMemoryRedisClient here; this just keeps the real module
// from connecting to Redis on import.
vi.mock("@/lib/server/redis", () => ({ kvDebug: vi.fn(), kvDebugEnabled: () => false }));

const LOCK_KEY = "lock:writes";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("KvStorage write lock", () => {
  it("refuses to save outside withWriteLock and stores nothing", async () => {
    const storage = new KvStorage(new InMemoryRedisClient());
    await expect(storage.savePlayers([])).rejects.toThrow("Refusing to save players outside withWriteLock()");
    expect(await storage.loadPlayers()).toEqual([]);
  });

  it("runs overlapping writes one after the other", async () => {
    const client = new InMemoryRedisClient();
    const events: string[] = [];
    const write = (name: string) =>
      new KvStorage(client).withWriteLock(async () => {
        events.push(`${name} start`);
        await sleep(30);
        events.push(`${name} end`);
      });

    await Promise.all([write("a"), write("b")]);

    expect(events).toEqual(["a start", "a end", "b start", "b end"]);
  });

  it("answers 503 when another write holds the lock for longer than waitMs", async () => {
    const client = new InMemoryRedisClient();
    await client.acquireLock(LOCK_KEY, "someone-else", 10_000);
    const storage = new KvStorage(client, { waitMs: 60 });

    const result = storage.withWriteLock(async () => "never");

    await expect(result).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(result).rejects.toMatchObject({ status: 503 });
  });

  it("takes over a lock whose holder crashed once it expires", async () => {
    const client = new InMemoryRedisClient();
    await client.acquireLock(LOCK_KEY, "crashed", 40);

    const result = await new KvStorage(client).withWriteLock(async () => "written");

    expect(result).toBe("written");
  });

  it("releases the lock when the write throws", async () => {
    const client = new InMemoryRedisClient();
    const storage = new KvStorage(client, { waitMs: 0 });

    await expect(storage.withWriteLock(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");

    expect(storage.holdsWriteLock()).toBe(false);
    expect(await client.acquireLock(LOCK_KEY, "next", 1_000)).toBe(true);
  });

  it("runs a nested withWriteLock inside the held lock instead of waiting for itself", async () => {
    const storage = new KvStorage(new InMemoryRedisClient(), { waitMs: 0 });
    const result = await storage.withWriteLock(() =>
      storage.withWriteLock(async () => {
        await storage.savePlayers([]);
        return storage.holdsWriteLock();
      }),
    );
    expect(result).toBe(true);
    expect(storage.holdsWriteLock()).toBe(false);
  });
});

describe("KvStorage write lock per group", () => {
  it("doesn't make one group wait for another group's write", async () => {
    const client = new InMemoryRedisClient();
    await client.acquireLock(LOCK_KEY, "legacy-writer", 10_000);
    const groupB = new KvStorage(client, { namespace: "g:b:", waitMs: 0 });

    const result = await groupB.withWriteLock(async () => {
      await groupB.savePlayers([]);
      return "written";
    });

    expect(result).toBe("written");
  });

  it("holds the group's own lock key while writing", async () => {
    const client = new InMemoryRedisClient();
    const groupB = new KvStorage(client, { namespace: "g:b:" });

    const heldDuringWrite = await groupB.withWriteLock(async () => !(await client.acquireLock("g:b:lock:writes", "other", 1_000)));

    expect(heldDuringWrite).toBe(true);
    expect(await client.acquireLock(LOCK_KEY, "legacy", 1_000)).toBe(true);
  });

  it("refuses a save in one group while only another group's lock is held", async () => {
    const client = new InMemoryRedisClient();
    const groupA = new KvStorage(client, { namespace: "g:a:" });
    const groupB = new KvStorage(client, { namespace: "g:b:" });

    await expect(groupA.withWriteLock(() => groupB.savePlayers([]))).rejects.toThrow(
      "Refusing to save g:b:players outside withWriteLock()",
    );
  });
});

describe("InMemoryRedisClient locks", () => {
  it("only lets the current holder release the lock", async () => {
    const client = new InMemoryRedisClient();
    await client.acquireLock(LOCK_KEY, "old", 10);
    await sleep(20);
    expect(await client.acquireLock(LOCK_KEY, "new", 1_000)).toBe(true);

    await client.releaseLock(LOCK_KEY, "old");

    expect(await client.acquireLock(LOCK_KEY, "third", 1_000)).toBe(false);
  });
});
