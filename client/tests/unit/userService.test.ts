import { describe, expect, it, vi } from "vitest";
import { InMemoryRedisClient } from "@/lib/server/redis-client";
import { AccountStorage } from "@/lib/server/accounts/storage";
import { UserService } from "@/lib/server/accounts/users";
import { hashPassword } from "@/lib/server/accounts/passwords";

vi.mock("@/lib/server/redis", () => ({ kvDebug: vi.fn(), kvDebugEnabled: () => false }));

// Sign-in upgrades an outdated hash; integration tests can't change the
// hashing policy, so this is checked here over an in-memory Redis.

const OLD_POLICY = { algorithm: "scrypt", ln: 10, r: 8, p: 1 } as const;

async function seedUser(storage: AccountStorage, passwordHash: string) {
  const user = {
    id: "u1", name: "Nora", email: "nora@nordlys.test", passwordHash, tokenVersion: 0, createdAt: "2026-12-10T12:00:00.000Z", memberships: [],
  };
  await storage.withWriteLock(() => storage.saveUser(user));
  return user;
}

describe("UserService.signIn", () => {
  it("re-hashes a password stored with outdated settings, and still signs in with it", async () => {
    const storage = new AccountStorage(new InMemoryRedisClient());
    const old = await seedUser(storage, await hashPassword("correct horse", OLD_POLICY));
    const users = new UserService(storage);

    const signedIn = await users.signIn("nora@nordlys.test", "correct horse");

    expect(signedIn?.id).toBe("u1");
    const stored = await storage.findUser("u1");
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored).toEqual({ ...old, passwordHash: stored?.passwordHash });
    expect(await users.signIn("nora@nordlys.test", "correct horse")).not.toBeNull();
  });

  it("leaves the hash alone after a wrong password", async () => {
    const storage = new AccountStorage(new InMemoryRedisClient());
    const old = await seedUser(storage, await hashPassword("correct horse", OLD_POLICY));

    expect(await new UserService(storage).signIn("nora@nordlys.test", "wrong")).toBeNull();
    expect((await storage.findUser("u1"))?.passwordHash).toBe(old.passwordHash);
  });

  it("never signs in to an account that has no password, as one made with GitHub", async () => {
    const storage = new AccountStorage(new InMemoryRedisClient());
    const user = { id: "u3", name: "Lars", email: "lars@nordlys.test", githubId: 4242, githubLogin: "mscott", tokenVersion: 0, createdAt: "", memberships: [] };
    await storage.withWriteLock(() => storage.saveUser(user));
    const users = new UserService(storage);

    expect(await users.signIn("lars@nordlys.test", "")).toBeNull();
    expect(await users.signIn("lars@nordlys.test", "anything at all")).toBeNull();
  });

  it("refuses to save an account outside the lock", async () => {
    const storage = new AccountStorage(new InMemoryRedisClient());
    await expect(
      storage.saveUser({ id: "u2", name: "Henrik", email: "henrik@nordlys.test", passwordHash: "x", tokenVersion: 0, createdAt: "", memberships: [] }),
    ).rejects.toThrow("Refusing to save an account outside withWriteLock()");
  });
});
