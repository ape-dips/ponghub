import { describe, expect, it } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { browser, type AccountBody, type Membership } from "./harness/accounts";
import { join, members, signedUp, userId, type Browser } from "./harness/leagues";
import { inLeague } from "./harness/leagueRoutes";
import { seedSampleData } from "./harness/seed";
import type { Match, Player, Season } from "@/lib/types";

// The seed datasets' accounts and leagues (#327), read back through the app's
// own routes: what `pnpm redis:seed` writes is what the account and settings
// pages show with the accounts toggle on. The accounts sign in through Better
// Auth, which the seed wrote them into (#356). They're documented in the README
// and docs/accounts.md; this test keeps those docs honest.

const PASSWORD = "ponghub-seed";
const OFFICE = "legacy";
const LUNSJ = "seed-lunsj";

type SiteAdminRow = { userId: string; name: string; email: string | null; fromEnv: boolean };

async function signedIn(email: string): Promise<Browser> {
  const who = browser({ ip: "203.0.113.70" });
  const res = await who.signIn(email, PASSWORD);
  if (res.status !== 200) throw new Error(`sign-in ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return who;
}

const sessionOf = async (who: Browser) => (await who.session()).body.user!;
const roles = (memberships: Membership[]) => memberships.map(({ name, role }) => `${name}: ${role}`);

describe("office", () => {
  it.each([
    ["siteadmin@example.com", "Marius", true, ["Tromsø: admin"]],
    ["admin@example.com", "Ida", false, ["Tromsø: admin", "Lunsjligaen: member"]],
    ["lunsj-admin@example.com", "Jørgen", false, ["Lunsjligaen: admin", "Tromsø: member"]],
    ["member@example.com", "Siri", false, ["Tromsø: member", "Lunsjligaen: member"]],
    ["aase@example.com", "Åse", false, ["Tromsø: member"]],
    ["stian@example.com", "Stian", false, ["Lunsjligaen: member"]],
    ["noleague@example.com", "Kaja", false, []],
  ])("%s signs in with the seed password as %s", async (email, name, siteAdmin, leagues) => {
    await seedSampleData("office");

    const user = await sessionOf(await signedIn(email));

    expect({ name: user.name, email: user.email, siteAdmin: user.siteAdmin, leagues: roles(user.memberships) }).toEqual({
      name,
      email,
      siteAdmin,
      leagues,
    });
  });

  it("stores Marius as a site admin the UI can remove, not one set on the server", async () => {
    await seedSampleData("office");
    const marius = await signedIn("siteadmin@example.com");

    const res = await marius.get<{ siteAdmins: SiteAdminRow[] }>("/backend/admin/site-admins");

    expect(res.body.siteAdmins).toEqual([{ userId: "seed-marius", name: "Marius", email: "siteadmin@example.com", fromEnv: false }]);
  });

  it("lists each league's members in the order they joined, the GitHub account without an email", async () => {
    await seedSampleData("office");
    const marius = await signedIn("siteadmin@example.com");

    const office = (await members(marius, OFFICE)).body.members!;
    const lunsj = (await members(await signedIn("lunsj-admin@example.com"), LUNSJ)).body.members!;

    expect(office.map((m) => [m.name, m.email, m.role])).toEqual([
      ["Marius", "siteadmin@example.com", "admin"],
      ["Ida", "admin@example.com", "admin"],
      ["Jørgen", "lunsj-admin@example.com", "member"],
      ["Siri", "member@example.com", "member"],
      ["Åse", "aase@example.com", "member"],
      ["Kristoffer", null, "member"],
    ]);
    expect(lunsj.map((m) => [m.name, m.role])).toEqual([
      ["Ida", "member"],
      ["Jørgen", "admin"],
      ["Siri", "member"],
      ["Stian", "member"],
    ]);
  });

  it("gives Lunsjligaen its own players, matches and active season, apart from Tromsø's", async () => {
    await seedSampleData("office");

    const players = (await inLeague(LUNSJ).get<Player[]>("/backend/players")).body;
    const matches = (await inLeague(LUNSJ).get<Match[]>("/backend/matches")).body;
    const season = (await inLeague(LUNSJ).get<Season>("/backend/seasons/current")).body;

    expect(players.map((p) => p.name)).toEqual(["Jørgen", "Siri", "Stian", "Ida", "Thea", "Sander"]);
    expect(matches).toHaveLength(30);
    expect(season).toMatchObject({ id: 1, isActive: true });
    expect((await inLeague(OFFICE).get<Player[]>("/backend/players")).body).toHaveLength(17);
  });

  it("lets a new account join Lunsjligaen with its documented invite code", async () => {
    await seedSampleData("office");
    const nora = await signedUp({ email: "nora@nordlys.test", name: "Nora" });

    const res = await join(nora, "smashserve");

    expect(res.status).toBe(200);
    expect(roles((await sessionOf(nora)).memberships)).toEqual(["Lunsjligaen: member"]);
  });
});

describe("stress", () => {
  it("puts 40 more members with awkward names in Tromsø, and names the second league at length", async () => {
    await seedSampleData("stress");
    const marius = await signedIn("siteadmin@example.com");

    const office = (await members(marius, OFFICE)).body.members!;
    const ida = await sessionOf(await signedIn("admin@example.com"));

    expect(office).toHaveLength(46);
    expect(office.map((m) => m.name)).toContain("Maximilian Alexander von Habsburg-Kristoffersen");
    expect(office.at(-1)).toMatchObject({ name: "Live Sæther", email: "stress-40@example.com", role: "member" });
    expect((await sessionOf(await signedIn("stress-40@example.com"))).name).toBe("Live Sæther");
    expect(roles(ida.memberships)).toEqual(["Tromsø: admin", "Torsdagsligaen for spesielt interesserte bordtennisspillere: member"]);
    // Better Auth hashes each of the 47 passwords as sign-up does, on purpose slowly.
  }, 30_000);
});

describe("empty", () => {
  it("has one account, a site admin in no league", async () => {
    await seedSampleData("empty");

    const marius = await signedIn("siteadmin@example.com");

    expect(await sessionOf(marius)).toMatchObject({ name: "Marius", siteAdmin: true, memberships: [] });
    expect((await members(marius, OFFICE)).body.members).toEqual([]);
    expect((await browser().signIn("admin@example.com", PASSWORD)).status).toBe(401);
    expect((await inLeague(LUNSJ).get<AccountBody>("/backend/players")).status).toBe(404);
  });
});

describe("seeding again", () => {
  it("replaces the previous seed's accounts and leagues and keeps everyone else's", async () => {
    await seedSampleData("office");
    const nora = await signedUp({ email: "nora@nordlys.test", name: "Nora", inviteCode: SHARED_SECRET });
    expect((await join(nora, "smashserve")).status).toBe(200);
    const noraId = await userId(nora);
    const marius = await signedIn("siteadmin@example.com");
    expect((await marius.post("/backend/admin/site-admins", { userId: noraId })).status).toBe(200);

    await seedSampleData("empty");

    expect((await browser().signIn("admin@example.com", PASSWORD)).status).toBe(401);
    expect(await sessionOf(nora)).toMatchObject({ siteAdmin: true, memberships: [expect.objectContaining({ leagueId: OFFICE })] });
    expect((await members(nora, OFFICE)).body.members!.map((m) => m.name)).toEqual(["Nora"]);

    await seedSampleData("office");

    expect(roles((await sessionOf(nora)).memberships)).toEqual(["Tromsø: member", "Lunsjligaen: member"]);
    const office = (await members(nora, OFFICE)).body.members!;
    expect(office.map((m) => m.name)).toEqual(["Nora", "Marius", "Ida", "Jørgen", "Siri", "Åse", "Kristoffer"]);
    const lunsj = (await members(nora, LUNSJ)).body.members!;
    expect(lunsj.map((m) => m.name)).toEqual(["Nora", "Ida", "Jørgen", "Siri", "Stian"]);
    const admins = (await nora.get<{ siteAdmins: SiteAdminRow[] }>("/backend/admin/site-admins")).body.siteAdmins;
    expect(admins.map((a) => a.name)).toEqual(["Nora", "Marius"]);
  });
});
