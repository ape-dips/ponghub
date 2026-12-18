import { afterEach, describe, expect, it, vi } from "vitest";
import { browser } from "./harness/accounts";
import { LARS as GITHUB_LARS, LARS_EMAILS, configureGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import { seedGitHubAccount } from "./harness/seed";
import { LARS, createLeague, siteAdmin, signedUp, userId } from "./harness/leagues";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Site admins stored in Redis (#324), next to the ones in PONGHUB_SITE_ADMINS,
// which always exist and can't be removed through the API.

type SiteAdminRow = { userId: string; name: string; email: string | null; fromEnv: boolean };
type Browser = ReturnType<typeof browser>;

const NORA = { email: "nora@nordlys.test", name: "Nora" };
const HENRIK = { email: "henrik@nordlys.test", name: "Henrik" };

const list = (who: Browser) => who.get<{ siteAdmins?: SiteAdminRow[]; error?: string }>("/backend/admin/site-admins");
const add = (who: Browser, id: unknown) =>
  who.post<{ siteAdmin?: SiteAdminRow; error?: string }>("/backend/admin/site-admins", { userId: id });
const remove = (who: Browser, id: string) =>
  who.send<{ removed?: string; error?: string }>("DELETE", `/backend/admin/site-admins/${id}`);
const accounts = (who: Browser, q = "") =>
  who.get<{ accounts?: { id: string; name: string; email: string | null }[]; error?: string }>(
    `/backend/admin/accounts${q ? `?q=${encodeURIComponent(q)}` : ""}`,
  );
const isSiteAdmin = async (who: Browser) => (await who.session()).body.user?.siteAdmin;

/** Lars (env site admin) and Nora (signed up, nothing else). */
async function larsAndNora() {
  const lars = await siteAdmin();
  const nora = await signedUp(NORA, "203.0.113.41");
  return { lars, nora, larsId: await userId(lars), noraId: await userId(nora) };
}

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["GET", "/backend/admin/site-admins"],
    ["POST", "/backend/admin/site-admins"],
    ["DELETE", "/backend/admin/site-admins/ID"],
    ["GET", "/backend/admin/accounts"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    const { lars, noraId } = await larsAndNora();
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await lars.send(method, path.replace("ID", noraId), { userId: noraId });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("who may manage site admins", () => {
  it("needs a session", async () => {
    const { noraId } = await larsAndNora();
    expect((await list(browser())).status).toBe(401);
    expect((await add(browser(), noraId)).status).toBe(401);
    expect((await remove(browser(), noraId)).status).toBe(401);
    expect((await accounts(browser())).status).toBe(401);
  });

  it("refuses changes from another site", async () => {
    const { lars, nora, noraId } = await larsAndNora();
    const evil = { Origin: "https://evil.test" };
    expect((await lars.send("POST", "/backend/admin/site-admins", { userId: noraId }, evil)).status).toBe(403);
    expect(await isSiteAdmin(nora)).toBe(false);
  });

  it("is for site admins only, group admins included", async () => {
    const { lars, nora, noraId } = await larsAndNora();
    const harstad = await createLeague(lars);
    const henrik = await signedUp({ ...HENRIK, inviteCode: harstad.inviteCode }, "203.0.113.42");
    // Henrik is a group admin, not a site admin.
    await lars.send("PUT", `/backend/leagues/${harstad.id}/members/${await userId(henrik)}`, { role: "admin" });

    for (const who of [nora, henrik]) {
      expect((await list(who)).status).toBe(403);
      expect((await add(who, noraId)).status).toBe(403);
      expect((await remove(who, noraId)).status).toBe(403);
      expect((await accounts(who)).status).toBe(403);
    }
    expect(await isSiteAdmin(nora)).toBe(false);
  });
});

describe("GET /backend/admin/site-admins", () => {
  it("lists the env admins resolved to their accounts", async () => {
    const { lars, larsId } = await larsAndNora();

    const res = await list(lars);

    expect(res.status).toBe(200);
    expect(res.body.siteAdmins).toEqual([{ userId: larsId, name: LARS.name, email: LARS.email, fromEnv: true }]);
  });

  it("resolves a github: entry to the account signing in with it, and leaves out entries with no account yet", async () => {
    const lars = await siteAdmin();
    const larsId = await userId(lars);
    configureGitHub();
    const github = fakeGitHub();
    const fromGitHub = browser();
    await signInWithGitHub(fromGitHub);
    github.restore();
    const gh = await userId(fromGitHub);
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${larsId},github:${GITHUB_LARS.id},github:999,user:no-such-account`);

    const res = await list(lars);

    expect(res.body.siteAdmins).toEqual([
      { userId: larsId, name: LARS.name, email: LARS.email, fromEnv: true },
      { userId: gh, name: GITHUB_LARS.name, email: LARS_EMAILS[0].email, fromEnv: true },
    ]);
  });

  it("leaves out a github: entry whose account was made before Better Auth", async () => {
    const lars = await siteAdmin();
    const larsId = await userId(lars);
    seedGitHubAccount({ id: GITHUB_LARS.id, login: GITHUB_LARS.login, name: GITHUB_LARS.name! });
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${larsId},github:${GITHUB_LARS.id}`);

    expect((await list(lars)).body.siteAdmins).toEqual([{ userId: larsId, name: LARS.name, email: LARS.email, fromEnv: true }]);
  });
});

describe("POST /backend/admin/site-admins", () => {
  it("makes an account a site admin, which then acts as one", async () => {
    const { lars, larsId, nora, noraId } = await larsAndNora();

    const res = await add(lars, noraId);

    expect(res.status).toBe(200);
    expect(res.body.siteAdmin).toEqual({ userId: noraId, name: NORA.name, email: NORA.email, fromEnv: false });
    expect(await isSiteAdmin(nora)).toBe(true);
    expect((await list(lars)).body.siteAdmins).toEqual([
      { userId: larsId, name: LARS.name, email: LARS.email, fromEnv: true },
      { userId: noraId, name: NORA.name, email: NORA.email, fromEnv: false },
    ]);
    // A stored site admin manages site admins and creates leagues like an env one.
    expect((await list(nora)).status).toBe(200);
    expect((await createLeague(nora, { name: "Bodø" })).name).toBe("Bodø");
  });

  it("is idempotent", async () => {
    const { lars, noraId } = await larsAndNora();
    await add(lars, noraId);

    const again = await add(lars, noraId);

    expect(again.status).toBe(200);
    expect((await list(lars)).body.siteAdmins!.filter((a) => a.userId === noraId)).toHaveLength(1);
  });

  it("answers 200 and adds nothing for an env admin", async () => {
    const { lars, larsId } = await larsAndNora();

    const res = await add(lars, larsId);

    expect(res.status).toBe(200);
    expect(res.body.siteAdmin).toEqual({ userId: larsId, name: LARS.name, email: LARS.email, fromEnv: true });
  });

  it("answers 404 for an account that doesn't exist, 400 without a user id", async () => {
    const { lars } = await larsAndNora();
    expect((await add(lars, "3f1c0000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await add(lars, "../auth:user:x")).status).toBe(404);
    expect((await add(lars, undefined)).status).toBe(400);
    expect((await add(lars, 42)).status).toBe(400);
    expect((await lars.post("/backend/admin/site-admins", "not json")).status).toBe(400);
  });
});

describe("DELETE /backend/admin/site-admins/[userId]", () => {
  it("removes a stored site admin", async () => {
    const { lars, larsId, nora, noraId } = await larsAndNora();
    await add(lars, noraId);

    const res = await remove(lars, noraId);

    expect(res.status).toBe(200);
    expect(res.body.removed).toBe(noraId);
    expect(await isSiteAdmin(nora)).toBe(false);
    expect((await list(lars)).body.siteAdmins!.map((a) => a.userId)).toEqual([larsId]);
  });

  it("refuses to remove an env admin: 409, set on the server", async () => {
    const { lars, larsId, nora, noraId } = await larsAndNora();
    await add(lars, noraId);

    const res = await remove(nora, larsId);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Set on the server");
    expect(await isSiteAdmin(lars)).toBe(true);
  });

  it("refuses to let a stored site admin remove themselves: 409", async () => {
    const { lars, nora, noraId } = await larsAndNora();
    await add(lars, noraId);

    const res = await remove(nora, noraId);

    expect(res.status).toBe(409);
    expect(await isSiteAdmin(nora)).toBe(true);
  });

  it("lets an env admin remove their stored entry, since the env keeps them a site admin", async () => {
    const { lars, larsId, nora, noraId } = await larsAndNora();
    await add(lars, noraId);
    // Nora was stored first, then added to the env as well.
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${larsId},user:${noraId}`);

    const res = await remove(nora, noraId);

    expect(res.status).toBe(200);
    expect(await isSiteAdmin(nora)).toBe(true);
    expect((await list(lars)).body.siteAdmins).toContainEqual({ userId: noraId, name: NORA.name, email: NORA.email, fromEnv: true });
  });

  it("answers 404 for an account that isn't a site admin", async () => {
    const { lars, noraId } = await larsAndNora();
    expect((await remove(lars, noraId)).status).toBe(404);
    expect((await remove(lars, "no-such-account")).status).toBe(404);
  });
});

describe("GET /backend/admin/accounts", () => {
  it("lists accounts to pick from, by name, filtered by name or email", async () => {
    const { lars, larsId, noraId } = await larsAndNora();
    const ghId = seedGitHubAccount({ id: GITHUB_LARS.id, login: GITHUB_LARS.login, name: GITHUB_LARS.name! });

    const all = await accounts(lars);
    expect(all.status).toBe(200);
    expect(all.body.accounts).toEqual([
      { id: larsId, name: LARS.name, email: LARS.email },
      { id: ghId, name: GITHUB_LARS.name, email: null },
      { id: noraId, name: NORA.name, email: NORA.email },
    ]);

    expect((await accounts(lars, "NORA")).body.accounts).toEqual([{ id: noraId, name: NORA.name, email: NORA.email }]);
    expect((await accounts(lars, "lars@")).body.accounts).toEqual([{ id: larsId, name: LARS.name, email: LARS.email }]);
    expect((await accounts(lars, "nobody")).body.accounts).toEqual([]);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
