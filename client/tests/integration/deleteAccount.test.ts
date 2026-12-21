import { afterEach, describe, expect, it, vi } from "vitest";
import { NORA, browser, type AuthErrorBody } from "./harness/accounts";
import { configureGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import { createLeague, members, setRole, siteAdmin, signedUp, userId, LARS } from "./harness/leagues";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Deleting your own account (#324) through Better Auth's deleteUser (#433):
// POST /backend/auth/delete-user with the password, or without one from a session
// signed in within the last day. Our refusals (the only admin of a league, the
// last site admin) and cleanup (memberships, hidden players, stored site admins)
// run in its beforeDelete and afterDelete.

type Browser = ReturnType<typeof browser>;
type DeleteBody = { success?: boolean; message?: string } & AuthErrorBody;

const deleteAccount = (who: Browser, body: { password?: string } = {}, headers: Record<string, string> = {}) =>
  who.send<DeleteBody>("POST", "/backend/auth/delete-user", body, headers);
const DAY_AND_AN_HOUR = 25 * 60 * 60 * 1000;
const later = () => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + DAY_AND_AN_HOUR });

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /backend/auth/delete-user", () => {
  it("deletes the account with its password: its memberships, every session, and frees the email", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);
    const laptop = browser({ ip: "203.0.113.51" });
    await laptop.signIn();

    const res = await deleteAccount(nora, { password: NORA.password });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, message: "User deleted" });
    expect((await nora.session()).body.user).toBeNull();
    expect((await laptop.session()).body.user).toBeNull();
    expect((await members(lars, harstad.id)).body.members!.map((m) => m.userId)).toEqual([await userId(lars)]);
    expect((await browser().signIn()).status).toBe(401);
    expect((await browser({ ip: "203.0.113.50" }).signUp()).body.user).toMatchObject({ email: NORA.email });
    expect((await lars.get<{ accounts?: { id: string }[] }>("/backend/admin/accounts")).body.accounts!.map((a) => a.id)).not.toContain(noraId);
  });

  it("refuses a wrong password: 400, and the account stays", async () => {
    const nora = await signedUp(NORA);

    const res = await deleteAccount(nora, { password: `${NORA.password}x` });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_PASSWORD");
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });

  it("deletes without the password from a session signed in within the last day", async () => {
    const nora = await signedUp(NORA);

    expect((await deleteAccount(nora)).status).toBe(200);
    expect((await nora.session()).body.user).toBeNull();
  });

  it("refuses without the password from a session older than a day, but takes the password then", async () => {
    const nora = await signedUp(NORA);
    later();

    const res = await deleteAccount(nora);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("SESSION_EXPIRED");
    expect((await nora.session()).body.user?.name).toBe("Nora");
    expect((await deleteAccount(nora, { password: NORA.password })).status).toBe(200);
  });

  it("deletes an account with no password (GitHub) from a fresh session, not an old one", async () => {
    configureGitHub();
    const github = fakeGitHub();
    try {
      const lars = browser({ ip: "203.0.113.55" });
      await signInWithGitHub(lars, { callbackURL: "/" });
      expect((await lars.session()).body.user).not.toBeNull();

      later();
      expect((await deleteAccount(lars)).body.code).toBe("SESSION_EXPIRED");
      vi.useRealTimers();

      expect((await deleteAccount(lars)).status).toBe(200);
      expect((await lars.session()).body.user).toBeNull();
    } finally {
      github.restore();
    }
  });

  it("needs a session", async () => {
    expect((await deleteAccount(browser(), { password: NORA.password })).status).toBe(401);
  });

  it("refuses a request from another site: 403, and the account stays", async () => {
    const nora = await signedUp(NORA);

    const res = await deleteAccount(nora, { password: NORA.password }, { Origin: "https://evil.test" });

    expect(res.status).toBe(403);
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });

  it("refuses to delete the only admin of a league: 409 naming it", async () => {
    const lars = await siteAdmin();
    await createLeague(lars, { name: "Harstad" });
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    const res = await deleteAccount(lars, { password: LARS.password });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Make someone else admin of Harstad first");
    expect((await lars.session()).body.user?.name).toBe("Lars");
    expect((await lars.signOut()).status).toBe(200);
    expect((await lars.signIn(LARS.email, LARS.password)).status).toBe(200);
  });

  it("deletes a league admin once the league has another admin", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    await setRole(lars, harstad.id, await userId(nora), "admin");
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    expect((await deleteAccount(lars, { password: LARS.password })).status).toBe(200);
    expect((await members(nora, harstad.id)).body.members!.map((m) => m.name)).toEqual(["Nora"]);
  });

  it("removes a stored site admin from the list with the account", async () => {
    const lars = await siteAdmin();
    const nora = await signedUp(NORA, "203.0.113.53");
    const noraId = await userId(nora);
    await lars.post("/backend/admin/site-admins", { userId: noraId });

    expect((await deleteAccount(nora, { password: NORA.password })).status).toBe(200);
    const list = await lars.get<{ siteAdmins?: { userId: string }[] }>("/backend/admin/site-admins");
    expect(list.body.siteAdmins!.map((a) => a.userId)).toEqual([await userId(lars)]);
  });

  it("refuses to delete the last site admin: 409", async () => {
    const lars = await siteAdmin();
    const nora = await signedUp(NORA, "203.0.113.54");
    await lars.post("/backend/admin/site-admins", { userId: await userId(nora) });
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    const res = await deleteAccount(nora, { password: NORA.password });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Make someone else a site admin first");
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });

  it("doesn't exist while the accounts toggle is off", async () => {
    const nora = await signedUp(NORA);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    expect((await deleteAccount(nora, { password: NORA.password })).status).toBe(404);
  });

  it("is Better Auth's endpoint now: the old DELETE /backend/auth/me is gone, and so is the emailed link's", async () => {
    const nora = await signedUp(NORA);

    expect((await nora.send("DELETE", "/backend/auth/me", { confirm: "Nora" })).status).toBe(405);
    expect((await nora.get("/backend/auth/delete-user/callback?token=anything")).status).toBe(404);
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });
});
