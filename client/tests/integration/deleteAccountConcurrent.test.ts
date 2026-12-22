import { describe, expect, it, vi } from "vitest";
import { NORA, browser, type AuthErrorBody } from "./harness/accounts";
import { createLeague, members, setRole, siteAdmin, signedUp, userId, LARS } from "./harness/leagues";
import { fakeRedisStore } from "./harness/fakeRedis";
import { testPassword } from "../fixtures/passwords";

// Two deletes at the same moment (#448). The refusals (only admin of a league,
// last site admin) run in Better Auth's beforeDelete and the delete after it, so
// the account lock is held from the check until our cleanup in afterDelete: the
// second delete's check waits and sees the first one gone.

type Browser = ReturnType<typeof browser>;
type DeleteBody = { success?: boolean; message?: string } & AuthErrorBody;

const OLA = { email: "ola@nordlys.test", password: testPassword(), name: "Ola" };

const deleteAccount = (who: Browser, password: string) =>
  who.send<DeleteBody>("POST", "/backend/auth/delete-user", { password });

/**
 * Both deletes at once; their statuses and bodies in the order given. Each step
 * after an account write comes late, so the other delete's check runs in between
 * unless the lock is still held.
 */
async function deleteBoth(a: [Browser, string], b: [Browser, string]) {
  fakeRedisStore.slowAccountLockReleases(300);
  const [first, second] = await Promise.all([deleteAccount(...a), deleteAccount(...b)]);
  return { statuses: [first.status, second.status], bodies: [first.body, second.body] };
}

describe("two deletes at once (#448)", () => {
  it("keeps an admin in a league whose two admins delete their accounts at the same moment", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars, { name: "Harstad" });
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    await setRole(lars, harstad.id, await userId(nora), "admin");
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    const { statuses, bodies } = await deleteBoth([lars, LARS.password], [nora, NORA.password]);

    expect([...statuses].sort()).toEqual([200, 409]);
    const refused = bodies[statuses.indexOf(409)];
    expect(refused.message).toBe("Make someone else admin of Harstad first");
    const survivor = statuses[0] === 409 ? lars : nora;
    const left = (await members(survivor, harstad.id)).body.members!;
    expect(left.map((m) => m.role)).toEqual(["admin"]);
  });

  it("keeps a site admin when the last two site admins delete their accounts at the same moment", async () => {
    const lars = await siteAdmin();
    const nora = await signedUp(NORA, "203.0.113.61");
    const ola = await signedUp(OLA, "203.0.113.62");
    await lars.post("/backend/admin/site-admins", { userId: await userId(nora) });
    await lars.post("/backend/admin/site-admins", { userId: await userId(ola) });
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    const { statuses, bodies } = await deleteBoth([nora, NORA.password], [ola, OLA.password]);

    expect([...statuses].sort()).toEqual([200, 409]);
    expect(bodies[statuses.indexOf(409)].message).toBe("Make someone else a site admin first");
    const survivor = statuses[0] === 409 ? nora : ola;
    const list = await survivor.get<{ siteAdmins?: { userId: string }[] }>("/backend/admin/site-admins");
    expect(list.body.siteAdmins!.map((a) => a.userId)).toEqual([await userId(survivor)]);
  });

  it("lets the next account write through once a delete is refused", async () => {
    const lars = await siteAdmin();
    await createLeague(lars, { name: "Harstad" });
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    expect((await deleteAccount(lars, LARS.password)).status).toBe(409);
    // A write that takes the account lock: it would wait and answer 503 if the refusal kept it.
    const res = await lars.send("PATCH", "/backend/auth/me", { name: "Lars Nordlys" });
    expect(res.status).toBe(200);
  });
});
