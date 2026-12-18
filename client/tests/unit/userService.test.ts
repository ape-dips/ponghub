import { describe, expect, it, vi } from "vitest";
import { InMemoryRedisClient } from "@/lib/server/redis-client";
import { AccountStorage } from "@/lib/server/accounts/storage";

vi.mock("@/lib/server/redis", () => ({ kvDebug: vi.fn(), kvDebugEnabled: () => false }));

// Over an in-memory Redis.

describe("UserService", () => {
  it("refuses to save an account outside the lock", async () => {
    const storage = new AccountStorage(new InMemoryRedisClient());
    await expect(storage.saveUser({ id: "u2", name: "Henrik", createdAt: "", memberships: [] })).rejects.toThrow(
      "Refusing to save an account outside withWriteLock()",
    );
  });
});
