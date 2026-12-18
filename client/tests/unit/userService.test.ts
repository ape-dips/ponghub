import { describe, expect, it, vi } from "vitest";
import { InMemoryRedisClient } from "@/lib/server/redis-client";
import { AccountStorage, type UserRecord } from "@/lib/server/accounts/storage";
import { UserService } from "@/lib/server/accounts/users";

vi.mock("@/lib/server/redis", () => ({ kvDebug: vi.fn(), kvDebugEnabled: () => false }));

// What integration tests can't reach over HTTP: an account made with GitHub
// before Better Auth (#268) can't sign in until #359, so only this sees what
// happens to one. Over an in-memory Redis.

const GITHUB_ONLY: UserRecord = { id: "u3", name: "Lars", githubId: 4242, githubLogin: "mscott", createdAt: "", memberships: [] };

describe("UserService", () => {
  it("won't disconnect GitHub from an account that has no other way to sign in", async () => {
    const storage = new AccountStorage(new InMemoryRedisClient());
    await storage.withWriteLock(() => storage.saveUser(GITHUB_ONLY));

    await expect(new UserService(storage).disconnectGitHub("u3")).rejects.toThrow("GitHub is the only way to sign in to this account");
    expect(await storage.findUserByGitHubId(4242)).toMatchObject({ id: "u3" });
  });

  it("refuses to save an account outside the lock", async () => {
    const storage = new AccountStorage(new InMemoryRedisClient());
    await expect(storage.saveUser({ id: "u2", name: "Henrik", createdAt: "", memberships: [] })).rejects.toThrow(
      "Refusing to save an account outside withWriteLock()",
    );
  });
});
