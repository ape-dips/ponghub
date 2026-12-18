import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { NORA, browser } from "./harness/accounts";
import { LARS as GITHUB_LARS, configureGitHub, connectGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import { createLeague, members, setRole, siteAdmin, signedUp, userId } from "./harness/leagues";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Your own account (#324): change your name, download your data, delete the
// account, disconnect GitHub. Same checks as the other account routes: toggle
// (404), session (401), same origin for writes (403).

type Browser = ReturnType<typeof browser>;
type ErrorBody = { error?: string };

const rename = (who: Browser, name: unknown) => who.send<{ user?: { name: string } } & ErrorBody>("PATCH", "/backend/auth/me", { name });
const exportData = (who: Browser) => who.get<Record<string, unknown> & ErrorBody>("/backend/auth/me/export");
const deleteAccount = (who: Browser, confirm: unknown) => who.send<ErrorBody>("DELETE", "/backend/auth/me", { confirm });
const disconnectGitHub = (who: Browser) => who.send<{ user?: unknown } & ErrorBody>("DELETE", "/backend/auth/github");

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["PATCH", "/backend/auth/me"],
    ["DELETE", "/backend/auth/me"],
    ["GET", "/backend/auth/me/export"],
    ["DELETE", "/backend/auth/github"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    const nora = await signedUp(NORA);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await nora.send(method, path, { name: "Nora B", confirm: "Nora" });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("checks every self-service route makes", () => {
  it.each([
    ["PATCH", "/backend/auth/me"],
    ["DELETE", "/backend/auth/me"],
    ["GET", "/backend/auth/me/export"],
    ["DELETE", "/backend/auth/github"],
  ] as const)("%s %s needs a session", async (method, path) => {
    expect((await browser().send(method, path, { name: "Nora B", confirm: "Nora" })).status).toBe(401);
  });

  it.each([
    ["PATCH", "/backend/auth/me"],
    ["DELETE", "/backend/auth/me"],
    ["DELETE", "/backend/auth/github"],
  ] as const)("%s %s refuses a request from another site", async (method, path) => {
    const nora = await signedUp(NORA);
    const res = await nora.send(method, path, { name: "Nora B", confirm: "Nora" }, { Origin: "https://evil.test" });
    expect(res.status).toBe(403);
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });
});

describe("PATCH /backend/auth/me", () => {
  it("changes your name, trimmed", async () => {
    const nora = await signedUp(NORA);

    const res = await rename(nora, "  Nora Berg  ");

    expect(res.status).toBe(200);
    expect(res.body.user?.name).toBe("Nora Berg");
    expect((await nora.session()).body.user?.name).toBe("Nora Berg");
  });

  it.each([
    ["empty", "   ", "Enter your name"],
    ["missing", undefined, "Enter your name"],
    ["not text", 42, "Enter your name"],
    ["too long", "N".repeat(61), "Names can be at most 60 characters"],
  ])("refuses a name that is %s with 400", async (_, name, error) => {
    const nora = await signedUp(NORA);

    const res = await rename(nora, name);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(error);
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });

  it("refuses a body that isn't JSON with 400", async () => {
    const nora = await signedUp(NORA);
    expect((await nora.send("PATCH", "/backend/auth/me", "not json")).status).toBe(400);
  });
});

describe("GET /backend/auth/me/export", () => {
  it("downloads your account, leagues and sign-in methods, never a hash", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    await nora.post("/backend/leagues/join", { code: SHARED_SECRET });
    const noraId = await userId(nora);

    const res = await exportData(nora);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="ponghub-account.json"');
    expect(res.body).toEqual({
      exportedAt: expect.any(String),
      account: { id: noraId, name: "Nora", email: NORA.email, github: null, createdAt: expect.any(String), siteAdmin: false },
      signInMethods: ["password"],
      leagues: [
        { id: harstad.id, name: "Harstad", role: "member" },
        { id: "legacy", name: expect.any(String), role: "member" },
      ],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash|tokenVersion|inviteCode/);
  });
});

describe("DELETE /backend/auth/me", () => {
  it("deletes the account, its memberships and the session", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);

    const res = await deleteAccount(nora, "Nora");

    expect(res.status).toBe(204);
    expect((await nora.session()).body.user).toBeNull();
    expect((await members(lars, harstad.id)).body.members!.map((m) => m.userId)).toEqual([await userId(lars)]);
    expect((await browser().signIn()).status).toBe(401);
    // The email is free again.
    expect((await browser({ ip: "203.0.113.50" }).signUp()).body.user).toMatchObject({ email: NORA.email });
    expect((await lars.get<{ accounts?: { id: string }[] }>("/backend/admin/accounts")).body.accounts!.map((a) => a.id)).not.toContain(noraId);
  });

  it("ends every session of the account, not only this browser's", async () => {
    await signedUp(NORA);
    const laptop = browser({ ip: "203.0.113.51" });
    await laptop.signIn();
    const phone = browser({ ip: "203.0.113.52" });
    await phone.signIn();

    expect((await deleteAccount(phone, "Nora")).status).toBe(204);
    expect((await laptop.session()).body.user).toBeNull();
  });

  it("needs your account name to confirm: 400 otherwise", async () => {
    const nora = await signedUp(NORA);

    for (const confirm of ["nora", "Nor", "", undefined]) {
      const res = await deleteAccount(nora, confirm);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Type your account name to confirm");
    }
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });

  it("refuses to delete the only admin of a league: 409 naming it", async () => {
    const lars = await siteAdmin();
    await createLeague(lars, { name: "Harstad" });
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    const res = await deleteAccount(lars, "Lars");

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Make someone else admin of Harstad first");
    expect((await lars.session()).body.user?.name).toBe("Lars");
  });

  it("deletes a league admin once the league has another admin", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    await setRole(lars, harstad.id, await userId(nora), "admin");
    // Not a site admin, so this is only about Harstad's admins.
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    expect((await deleteAccount(lars, "Lars")).status).toBe(204);
    expect((await members(nora, harstad.id)).body.members!.map((m) => m.name)).toEqual(["Nora"]);
  });

  it("removes a stored site admin from the list with the account", async () => {
    const lars = await siteAdmin();
    const nora = await signedUp(NORA, "203.0.113.53");
    const noraId = await userId(nora);
    await lars.post("/backend/admin/site-admins", { userId: noraId });

    expect((await deleteAccount(nora, "Nora")).status).toBe(204);
    const list = await lars.get<{ siteAdmins?: { userId: string }[] }>("/backend/admin/site-admins");
    expect(list.body.siteAdmins!.map((a) => a.userId)).toEqual([await userId(lars)]);
  });

  it("refuses to delete the last site admin: 409", async () => {
    const lars = await siteAdmin();
    const nora = await signedUp(NORA, "203.0.113.54");
    await lars.post("/backend/admin/site-admins", { userId: await userId(nora) });
    // The env lists nobody now: Nora is the only site admin left.
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    const res = await deleteAccount(nora, "Nora");

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Make someone else a site admin first");
  });
});

describe("DELETE /backend/auth/github", () => {
  let github: ReturnType<typeof fakeGitHub>;
  beforeEach(() => {
    configureGitHub();
    github = fakeGitHub();
  });
  afterEach(() => github.restore());

  it("disconnects GitHub from an account that also has a password", async () => {
    const nora = await signedUp(NORA);
    await connectGitHub(nora);
    expect((await exportData(nora)).body.signInMethods).toEqual(["password", "github"]);
    expect((await exportData(nora)).body.account).toEqual(expect.objectContaining({ github: { id: GITHUB_LARS.id } }));

    const res = await disconnectGitHub(nora);

    expect(res.status).toBe(200);
    expect((await exportData(nora)).body.signInMethods).toEqual(["password"]);
    // Another account can connect that GitHub account now.
    const other = await signedUp({ email: "ola@nordlys.test", name: "Ola" }, "203.0.113.55");
    expect((await connectGitHub(other)).status).toBe(302);
    expect((await exportData(other)).body.signInMethods).toEqual(["password", "github"]);
  });

  it("refuses to disconnect GitHub from an account that has no other way to sign in", async () => {
    const lars = browser();
    await signInWithGitHub(lars);

    const res = await disconnectGitHub(lars);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("GitHub is the only way to sign in to this account");
    expect((await exportData(lars)).body.signInMethods).toEqual(["github"]);
  });

  it("answers 404 when no GitHub account is connected", async () => {
    const nora = await signedUp(NORA);
    expect((await disconnectGitHub(nora)).status).toBe(404);
  });
});
