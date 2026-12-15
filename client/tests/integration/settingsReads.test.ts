import { describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { NORA, browser } from "./harness/accounts";
import { LARS as GITHUB_LARS, configureGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import { createLeague, join, setRole, siteAdmin, signedUp, userId } from "./harness/leagues";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// The reads the settings pages need (#325): your own account's details for
// Profile and Your leagues, and every league for Site > Leagues.

type Browser = ReturnType<typeof browser>;
type MeBody = {
  user?: { id: string; name: string };
  signInMethods?: string[];
  github?: { login: string | null } | null;
  soleAdminOf?: string[];
  error?: string;
};
type LeagueRow = { id: string; name: string; members: number; createdAt: string | null };

const me = (who: Browser) => who.get<MeBody>("/backend/auth/me");
const leagues = (who: Browser) => who.get<{ leagues?: LeagueRow[]; error?: string }>("/backend/leagues");

describe("while the accounts toggle is off (production)", () => {
  it.each(["/backend/auth/me", "/backend/leagues"])("GET %s doesn't exist", async (path) => {
    const lars = await siteAdmin();
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await lars.get(path);

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("GET /backend/auth/me", () => {
  it("needs a session", async () => {
    expect((await me(browser())).status).toBe(401);
  });

  it("shows how you sign in and the leagues where you're the only admin", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const tromso = await createLeague(lars, { name: "Tromsø" });
    const nora = await signedUp({ ...NORA, inviteCode: tromso.inviteCode });
    await setRole(lars, tromso.id, await userId(nora), "admin");

    const res = await me(lars);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({
      user: expect.objectContaining({ id: await userId(lars), name: "Lars", siteAdmin: true }),
      signInMethods: ["password"],
      github: null,
      soleAdminOf: [harstad.id],
    });
  });

  it("shows a member as the only admin of nothing", async () => {
    const nora = await signedUp(NORA);
    await join(nora, SHARED_SECRET);

    expect((await me(nora)).body.soleAdminOf).toEqual([]);
  });

  it("shows GitHub and its login for an account made with GitHub, with no password", async () => {
    configureGitHub();
    const github = fakeGitHub();
    const lars = browser({ ip: "203.0.113.60" });
    await signInWithGitHub(lars);
    github.restore();

    const res = await me(lars);

    expect(res.body.signInMethods).toEqual(["github"]);
    expect(res.body.github).toEqual({ login: GITHUB_LARS.login });
    expect(res.body.user).toEqual(expect.objectContaining({ email: null }));
  });
});

describe("GET /backend/leagues", () => {
  it("needs a session", async () => {
    expect((await leagues(browser())).status).toBe(401);
  });

  it("is for site admins only", async () => {
    await siteAdmin();
    const nora = await signedUp(NORA);

    const res = await leagues(nora);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Only site admins can do that");
  });

  it("lists every league with its member count and when it was made, the legacy league first", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    await signedUp({ ...NORA, inviteCode: harstad.inviteCode });

    const res = await leagues(lars);

    expect(res.status).toBe(200);
    expect(res.body.leagues).toEqual([
      { id: "legacy", name: expect.any(String), members: 0, createdAt: null },
      { id: harstad.id, name: "Harstad", members: 2, createdAt: harstad.createdAt },
    ]);
  });
});
