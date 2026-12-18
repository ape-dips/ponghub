import { afterEach, describe, expect, it, vi } from "vitest";
import { isEnvSiteAdmin, parseSiteAdmins } from "@/lib/server/accounts/siteAdmins";
import { AccountStorage, type AuthAccount, type AuthUserLookup } from "@/lib/server/accounts/storage";
import { InMemoryRedisClient } from "@/lib/server/redis-client";

// siteAdmins.ts reads the stored site admins (#324) through AccountStorage; these tests don't reach Redis.
vi.mock("@/lib/server/redis", () => ({ kvDebug: vi.fn(), kvDebugEnabled: () => false }));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("PONGHUB_SITE_ADMINS", () => {
  it("keeps account and GitHub ids and drops everything else, email addresses above all", () => {
    const admins = parseSiteAdmins(" user:3f1c-aa , github:583231,nora@nordlys.test,email:nora@nordlys.test,github:octocat,user:,user:a:b,");
    expect([...admins]).toEqual(["user:3f1c-aa", "github:583231"]);
  });

  it("is empty when unset", () => {
    expect(parseSiteAdmins(undefined).size).toBe(0);
  });

  // Better Auth's account table (#359), as AccountStorage asks it.
  const signsInWith: Record<string, AuthAccount[]> = {
    u2: [{ id: "a1", providerId: "credential", accountId: "u2" }, { id: "a2", providerId: "github", accountId: "583231" }],
    u3: [{ id: "a3", providerId: "github", accountId: "1" }],
  };
  const asked: string[] = [];
  const lookup: AuthUserLookup = {
    find: async () => null,
    existing: async () => new Set(),
    accounts: async (id) => {
      asked.push(id);
      return signsInWith[id] ?? [];
    },
    ownerOf: async () => null,
  };
  const storage = () => new AccountStorage(new InMemoryRedisClient(), lookup);

  it("matches a user by account id or by the GitHub id they sign in with", async () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", "user:u1,github:583231");
    expect(await isEnvSiteAdmin({ id: "u1" }, storage())).toBe(true);
    expect(await isEnvSiteAdmin({ id: "u2", betterAuth: true }, storage())).toBe(true);
    expect(await isEnvSiteAdmin({ id: "u3", betterAuth: true }, storage())).toBe(false);
    expect(await isEnvSiteAdmin({ id: "u4", betterAuth: true }, storage())).toBe(false);
  });

  it("asks Better Auth only when the env lists a GitHub id, and never for an account from before it", async () => {
    asked.length = 0;
    vi.stubEnv("PONGHUB_SITE_ADMINS", "user:u1");
    expect(await isEnvSiteAdmin({ id: "u2", betterAuth: true }, storage())).toBe(false);
    vi.stubEnv("PONGHUB_SITE_ADMINS", "github:583231");
    expect(await isEnvSiteAdmin({ id: "u2" }, storage())).toBe(false);
    expect(asked).toEqual([]);
  });
});
