import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteAuthUser, migrateAuthDatabase } from "./harness/authDatabase";
import { fakeMail, linkIn } from "./harness/mail";
import { emailBrowser, type SignUpBody } from "./harness/betterAuth";
import { createLeague, removeMember, setRole, siteAdmin, userId, type Browser } from "./harness/leagues";
import { accountIndex, memberIndex, seedGitHubAccount, storedSiteAdminIds } from "./harness/seed";

// Consistency rule 4 of #364 (#375): accounts live in Postgres and their
// memberships in Redis, so a Better Auth user can disappear from Postgres while
// Redis still lists its id. Reads skip such ids (betterAuthSession.test.ts);
// the next write to a list drops them, so the drift heals. Accounts from before
// Better Auth (a record with no `betterAuth` marker, like a GitHub-only account
// made before #356) are never dropped: Kristoffer below is one.

let mail: ReturnType<typeof fakeMail>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => mail.restore());

type Member = ReturnType<typeof emailBrowser> & { id: string };

/** A GitHub-only account from before #356: a Redis record with no Better Auth user. */
const KRISTOFFER = { id: 900000001, login: "kristoffer", name: "Kristoffer" };

/** Signs up with Better Auth, opens the verification link and signs in. */
async function betterAuthUser(): Promise<Member> {
  const who = emailBrowser();
  const signUp = await who.signUp<SignUpBody>();
  expect(signUp.status).toBe(200);
  expect((await who.open(linkIn(mail.to(who.account.email)[0]))).status).toBe(302);
  expect((await who.signIn()).status).toBe(200);
  return Object.assign(who, { id: signUp.body.user.id });
}

const join = (who: Member, code: string) => who.send("POST", "/backend/leagues/join", { code });
const addSiteAdmin = (lars: Browser, id: string) => lars.post("/backend/admin/site-admins", { userId: id });

/** Lars's league with Kari and Ola in it, and Kari's Better Auth user deleted. */
async function leagueWithAStaleMember() {
  const lars = await siteAdmin();
  const harstad = await createLeague(lars);
  const kari = await betterAuthUser();
  const ola = await betterAuthUser();
  expect((await join(kari, harstad.inviteCode)).status).toBe(200);
  expect((await join(ola, harstad.inviteCode)).status).toBe(200);
  const larsId = await userId(lars);
  expect(memberIndex(harstad.id)).toEqual([larsId, kari.id, ola.id]);
  await deleteAuthUser(kari.id);
  return { lars, larsId, harstad, ola };
}

describe("a league's member index", () => {
  it("drops a member whose Better Auth user is gone when another member joins", async () => {
    const { larsId, harstad, ola } = await leagueWithAStaleMember();
    const nora = await betterAuthUser();

    expect((await join(nora, harstad.inviteCode)).status).toBe(200);

    expect(memberIndex(harstad.id)).toEqual([larsId, ola.id, nora.id]);
  });

  it("drops it when a member's role changes", async () => {
    const { lars, larsId, harstad, ola } = await leagueWithAStaleMember();

    expect((await setRole(lars, harstad.id, ola.id, "admin")).status).toBe(200);

    expect(memberIndex(harstad.id)).toEqual([larsId, ola.id]);
  });

  it("drops it when a member is removed", async () => {
    const { lars, larsId, harstad, ola } = await leagueWithAStaleMember();

    expect((await removeMember(lars, harstad.id, ola.id)).status).toBe(200);

    expect(memberIndex(harstad.id)).toEqual([larsId]);
  });
});

describe("the account index", () => {
  it("drops an account whose Better Auth user is gone when the next account is made, and keeps older ones", async () => {
    const lars = await siteAdmin();
    const kristoffer = seedGitHubAccount(KRISTOFFER);
    const kari = await betterAuthUser();
    await deleteAuthUser(kari.id);

    const ola = await betterAuthUser();

    expect(accountIndex()).toEqual([await userId(lars), kristoffer, ola.id]);
  });
});

describe("the stored site admins", () => {
  it("drop one whose Better Auth user is gone when the next one is added, and keep older ones", async () => {
    const lars = await siteAdmin();
    const kari = await betterAuthUser();
    const kristoffer = seedGitHubAccount(KRISTOFFER);
    expect((await addSiteAdmin(lars, kari.id)).status).toBe(200);
    expect((await addSiteAdmin(lars, kristoffer)).status).toBe(200);
    await deleteAuthUser(kari.id);
    const ola = await betterAuthUser();

    expect((await addSiteAdmin(lars, ola.id)).status).toBe(200);

    expect(storedSiteAdminIds()).toEqual([kristoffer, ola.id]);
  });
});
