import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/server/redis", () => ({ kvDebug: vi.fn(), kvDebugEnabled: () => false }));

import { InMemoryRedisClient } from "@/lib/server/redis-client";
import { KvStorage } from "@/lib/server/storage";
import { GROUP_DATA_KEYS } from "@/lib/server/groupKeys.mjs";

// GROUP_DATA_KEYS is the one list of what a league owns (#413): deleting a
// league (#326) and moving the legacy league (scripts/move-legacy-league.mjs)
// use it, so a key a service saves without being on it would be left behind.

/** Remembers every key saved or deleted through it. */
class RecordingClient extends InMemoryRedisClient {
  saved = new Set<string>();
  deleted: string[] = [];
  override async set<T>(key: string, value: T[]): Promise<void> {
    this.saved.add(key);
    await super.set(key, value);
  }
  override async deleteKey(key: string): Promise<void> {
    this.deleted.push(key);
    await super.deleteKey(key);
  }
}

const NAMESPACE = "g:abc123:";
// Every saveX() but saveList(), the private helper they all call.
const saveMethods = Object.getOwnPropertyNames(KvStorage.prototype).filter((name) => /^save/.test(name) && name !== "saveList");

describe("a league's keys", () => {
  it("finds the save methods to check", () => {
    expect(saveMethods.length).toBeGreaterThanOrEqual(5);
  });

  it("lists every key KvStorage saves for a league", async () => {
    const client = new RecordingClient();
    const storage = new KvStorage(client, { namespace: NAMESPACE });

    await storage.withWriteLock(async () => {
      for (const name of saveMethods) {
        await (storage as unknown as Record<string, (value: unknown) => Promise<void>>)[name]([]);
      }
    });

    const names = [...client.saved].map((key) => key.slice(NAMESPACE.length));
    expect([...client.saved].every((key) => key.startsWith(NAMESPACE))).toBe(true);
    const listed: readonly string[] = GROUP_DATA_KEYS;
    expect(names.filter((name) => !listed.includes(name))).toEqual([]);
  });

  it("is what deleting a league deletes", async () => {
    const client = new RecordingClient();
    const storage = new KvStorage(client, { namespace: NAMESPACE });

    await storage.withWriteLock(() => storage.deleteGroupData());

    expect(client.deleted).toEqual(GROUP_DATA_KEYS.map((name) => `${NAMESPACE}${name}`));
  });
});
