import { afterEach, describe, expect, it, vi } from "vitest";
import { isSiteAdmin, parseSiteAdmins } from "@/lib/server/accounts/siteAdmins";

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

  it("matches a user by account id or by GitHub id", () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", "user:u1,github:583231");
    expect(isSiteAdmin({ id: "u1" })).toBe(true);
    expect(isSiteAdmin({ id: "u2", githubId: 583231 })).toBe(true);
    expect(isSiteAdmin({ id: "u2", githubId: 1 })).toBe(false);
    expect(isSiteAdmin({ id: "u2", githubId: null })).toBe(false);
    expect(isSiteAdmin({ id: "u2" })).toBe(false);
  });
});
