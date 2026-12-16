import { describe, expect, it, vi } from "vitest";
import { SHARED_SECRET, anonymous } from "./harness/api";
import { browser } from "./harness/accounts";
import { inLeague } from "./harness/leagueRoutes";
import {
  createLeague,
  createPlayer,
  join,
  linkPlayer,
  members,
  removeMember,
  signedUp,
  unlinkPlayer,
  siteAdmin,
  userId,
  type Browser,
} from "./harness/leagues";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import type { Match, Player } from "@/lib/types";

// Accounts linked to players (#332). Joining a league gives the member a player
// named after the account; a league admin can link them to an older player
// instead; renaming the account renames its players; leaving hides the player.

const NORA = { email: "nora@nordlys.test", name: "Nora" };
const HENRIK = { email: "henrik@nordlys.test", name: "Henrik" };

const players = async (leagueId: string) => (await inLeague(leagueId).get<Player[]>("/backend/players")).body;
const named = async (leagueId: string, name: string) => (await players(leagueId)).find((p) => p.name === name);
const ratings = async (leagueId: string) =>
  Object.fromEntries((await players(leagueId)).map((p) => [p.id, p.seasons["1"]?.finalElo ?? null]));
const rename = (who: Browser, name: string) => who.send<{ error?: string }>("PATCH", "/backend/auth/me", { name });

async function record(who: Browser, leagueId: string, winnerId: number, loserId: number) {
  const res = await inLeague(leagueId, who).post<Match>("/backend/matches", {
    playerOneId: winnerId,
    playerTwoId: loserId,
    winnerId,
    scores: [11, 6],
  });
  if (res.status !== 201) throw new Error(`record: ${res.status} ${JSON.stringify(res.body)}`);
}

/** Lars (site admin) creates Harstad with two players from before accounts, who have played each other. */
async function harstadWithHistory() {
  const lars = await siteAdmin();
  const harstad = await createLeague(lars);
  const league = inLeague(harstad.id, lars);
  const old = (await league.post<Player>("/backend/players", { name: "Nora B." })).body;
  const rival = (await league.post<Player>("/backend/players", { name: "Kari" })).body;
  await record(lars, harstad.id, old.id, rival.id);
  await record(lars, harstad.id, rival.id, old.id);
  await record(lars, harstad.id, old.id, rival.id);
  return { lars, harstad, old, rival };
}

describe("joining a league", () => {
  it("gives the member a player named after the account, linked to it", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });

    const player = await named(harstad.id, "Nora");
    expect(player).toMatchObject({ name: "Nora" });
    expect(player).not.toHaveProperty("hidden");
    expect((await members(lars, harstad.id)).body.members).toContainEqual({
      userId: await userId(nora),
      name: "Nora",
      email: NORA.email,
      role: "member",
      player: { id: player!.id, name: "Nora", createdForAccount: true, nameBeforeLink: null },
    });
  });

  it("does the same through the join route, once, and in the legacy league with the shared code", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp(NORA);

    expect((await join(nora, harstad.inviteCode)).status).toBe(200);
    expect((await join(nora, harstad.inviteCode)).status).toBe(200);
    expect((await join(nora, SHARED_SECRET)).status).toBe(200);

    expect((await players(harstad.id)).map((p) => p.name)).toEqual(["Nora"]);
    expect((await anonymous.get<Player[]>("/backend/players")).body.map((p) => p.name)).toEqual(["Nora"]);
  });

  it("numbers the name when another player in the league has it", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    await inLeague(harstad.id, lars).post("/backend/players", { name: "nora" });

    await signedUp({ ...NORA, inviteCode: harstad.inviteCode });

    expect((await players(harstad.id)).map((p) => p.name)).toEqual(["nora", "Nora 2"]);
  });

  it("doesn't give the league's creator a player", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);

    expect(await players(harstad.id)).toEqual([]);
    expect((await members(lars, harstad.id)).body.members).toEqual([expect.objectContaining({ name: "Lars", player: null })]);
  });
});

describe("linking a member to an older player", () => {
  it("links them, takes the account's name, removes the empty player made at join, and keeps every rating", async () => {
    const { lars, harstad, old, rival } = await harstadWithHistory();
    const before = await ratings(harstad.id);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);

    const res = await linkPlayer(lars, harstad.id, noraId, old.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ member: { userId: noraId, name: "Nora", email: NORA.email, role: "member", player: { id: old.id, name: "Nora", createdForAccount: false, nameBeforeLink: "Nora B." } } });
    expect((await players(harstad.id)).map((p) => [p.id, p.name])).toEqual([
      [old.id, "Nora"],
      [rival.id, "Kari"],
    ]);
    expect(await ratings(harstad.id)).toEqual(before);
    expect((await inLeague(harstad.id).get<Match[]>("/backend/matches")).body).toHaveLength(3);
  });

  it("refuses (409) when the player made at join already has matches, and changes nothing", async () => {
    const { lars, harstad, old, rival } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const joined = (await named(harstad.id, "Nora"))!;
    await record(nora, harstad.id, joined.id, rival.id);
    const before = await players(harstad.id);

    const res = await linkPlayer(lars, harstad.id, await userId(nora), old.id);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Nora already has matches, so Nora can't be linked to Nora B." });
    expect(await players(harstad.id)).toEqual(before);
    expect((await members(lars, harstad.id)).body.members).toContainEqual(expect.objectContaining({ name: "Nora", player: { id: joined.id, name: "Nora", createdForAccount: true, nameBeforeLink: null } }));
  });

  it("refuses (409) a player another member is linked to", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const henrik = await signedUp({ ...HENRIK, inviteCode: harstad.inviteCode }, "203.0.113.31");
    expect((await linkPlayer(lars, harstad.id, await userId(nora), old.id)).status).toBe(200);

    const res = await linkPlayer(lars, harstad.id, await userId(henrik), old.id);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Nora is already linked to Nora" });
  });

  it("answers 400 for a playerId that isn't a number, 404 for an unknown player or someone not in the league", async () => {
    const { lars, harstad } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const outsider = await signedUp(HENRIK, "203.0.113.31");

    expect((await linkPlayer(lars, harstad.id, await userId(nora), "1")).status).toBe(400);
    expect((await linkPlayer(lars, harstad.id, await userId(nora), 999)).status).toBe(404);
    expect((await linkPlayer(lars, harstad.id, await userId(outsider), 1)).status).toBe(404);
    expect((await linkPlayer(lars, "nowhere", await userId(nora), 1)).status).toBe(404);
  });

  it("is for the league's admins and site admins: 401 signed out, 403 for members, 403 from another site", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);

    expect((await linkPlayer(browser(), harstad.id, noraId, old.id)).status).toBe(401);
    expect((await linkPlayer(nora, harstad.id, noraId, old.id)).status).toBe(403);
    const evil = await lars.send("PUT", `/backend/leagues/${harstad.id}/members/${noraId}/player`, { playerId: old.id }, { Origin: "https://evil.test" });
    expect(evil.status).toBe(403);
    expect((await named(harstad.id, "Nora B."))?.id).toBe(old.id);
  });

  it("doesn't exist while the accounts toggle is off", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const noraId = await userId(await signedUp({ ...NORA, inviteCode: harstad.inviteCode }));
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    expect((await linkPlayer(lars, harstad.id, noraId, old.id)).status).toBe(404);
  });
});

describe("creating a player for a member who has none", () => {
  it("gives the league's creator a player named after the account, linked to it", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    await inLeague(harstad.id, lars).post("/backend/players", { name: "Lars" });
    const larsId = await userId(lars);

    const res = await createPlayer(lars, harstad.id, larsId);

    expect(res.status).toBe(201);
    const player = (await named(harstad.id, "Lars 2"))!;
    expect(res.body).toEqual({ member: { userId: larsId, name: "Lars", email: expect.any(String), role: "admin", player: { id: player.id, name: "Lars 2", createdForAccount: true, nameBeforeLink: null } } });
    expect((await members(lars, harstad.id)).body.members).toEqual([expect.objectContaining({ player: { id: player.id, name: "Lars 2", createdForAccount: true, nameBeforeLink: null } })]);
  });

  it("refuses (409) a member who already has a player, and creates nothing", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });

    const res = await createPlayer(lars, harstad.id, await userId(nora));

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "Nora already plays as Nora" });
    expect((await players(harstad.id)).map((p) => p.name)).toEqual(["Nora"]);
  });

  it("is for the league's admins and site admins, behind the toggle", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const larsId = await userId(lars);

    expect((await createPlayer(browser(), harstad.id, larsId)).status).toBe(401);
    expect((await createPlayer(nora, harstad.id, larsId)).status).toBe(403);
    expect((await lars.send("POST", `/backend/leagues/${harstad.id}/members/${larsId}/player`, undefined, { Origin: "https://evil.test" })).status).toBe(403);
    expect((await createPlayer(lars, harstad.id, "nobody")).status).toBe(404);
    expect((await players(harstad.id)).map((p) => p.name)).toEqual(["Nora"]);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    expect((await createPlayer(lars, harstad.id, larsId)).status).toBe(404);
  });
});

describe("renaming your account", () => {
  it("renames your player in every league you're linked in, and nowhere else, keeping ratings", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const narvik = await createLeague(lars, { name: "Narvik" });
    await inLeague(narvik.id, lars).post("/backend/players", { name: "Nora" });
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    await join(nora, SHARED_SECRET);
    await linkPlayer(lars, harstad.id, await userId(nora), old.id);
    const before = await ratings(harstad.id);

    expect((await rename(nora, "Nora Berg")).status).toBe(200);

    expect((await named(harstad.id, "Nora Berg"))?.id).toBe(old.id);
    expect((await anonymous.get<Player[]>("/backend/players")).body.map((p) => p.name)).toEqual(["Nora Berg"]);
    expect((await players("legacy")).map((p) => p.name)).toEqual(["Nora Berg"]);
    expect((await players(narvik.id)).map((p) => p.name)).toEqual(["Nora"]);
    expect(await ratings(harstad.id)).toEqual(before);
  });

  it("numbers the name in a league where another player has it", async () => {
    const { lars, harstad } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });

    expect((await rename(nora, "Kari")).status).toBe(200);

    expect((await players(harstad.id)).map((p) => p.name).sort()).toEqual(["Kari", "Kari 2", "Nora B."]);
    expect((await members(lars, harstad.id)).body.members).toContainEqual(expect.objectContaining({ name: "Kari", player: expect.objectContaining({ name: "Kari 2" }) }));
  });
});

describe("leaving a league", () => {
  it("hides the player but keeps its matches and everyone's ratings; an admin can link them again after they rejoin", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);
    await linkPlayer(lars, harstad.id, noraId, old.id);
    const before = await ratings(harstad.id);

    expect((await removeMember(nora, harstad.id, noraId)).status).toBe(200);

    expect(await named(harstad.id, "Nora")).toMatchObject({ id: old.id, hidden: true });
    expect(await ratings(harstad.id)).toEqual(before);
    expect((await inLeague(harstad.id).get<Match[]>("/backend/matches")).body).toHaveLength(3);

    await join(nora, harstad.inviteCode);
    expect((await players(harstad.id)).map((p) => p.name)).toEqual(["Nora", "Kari", "Nora 2"]);
    expect((await linkPlayer(lars, harstad.id, noraId, old.id)).status).toBe(200);
    expect((await players(harstad.id)).map((p) => [p.id, p.name, p.hidden])).toEqual([
      [old.id, "Nora", undefined],
      [expect.any(Number), "Kari", undefined],
    ]);
  });

  it("drops the hidden player off the combined Leaderboard, keeping its league-mates and their ratings", async () => {
    const { lars, harstad, old, rival } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);
    await linkPlayer(lars, harstad.id, noraId, old.id);
    type Row = { id: number; name: string; rank: number; rating: number; league: { id: string } };
    const harstadRows = async () =>
      ((await anonymous.get<{ rows: Row[] }>("/backend/leaderboard")).body.rows ?? []).filter((r) => r.league.id === harstad.id);
    const before = await harstadRows();
    expect(before.map((r) => r.name).sort()).toEqual(["Kari", "Nora"]);

    expect((await removeMember(nora, harstad.id, noraId)).status).toBe(200);

    const after = await harstadRows();
    expect(after.map((r) => [r.id, r.name])).toEqual([[rival.id, "Kari"]]);
    expect(after[0].rating).toBe(before.find((r) => r.id === rival.id)!.rating);
  });

  it("hides the player when an admin removes the member, or the account is deleted", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const henrik = await signedUp({ ...HENRIK, inviteCode: harstad.inviteCode }, "203.0.113.31");

    expect((await removeMember(lars, harstad.id, await userId(nora))).status).toBe(200);
    expect((await henrik.send("DELETE", "/backend/auth/me", { confirm: "Henrik" })).status).toBe(204);

    expect((await players(harstad.id)).map((p) => [p.name, p.hidden])).toEqual([
      ["Nora", true],
      ["Henrik", true],
    ]);
  });
});

// Undoing a link (#343): the player gets back the name it had before the link
// and the member has no player; Change player is unlink + link.
describe("unlinking a member's player", () => {
  it("gives a wrongly linked player its old name back, keeps its matches and every rating, and leaves the member with no player", async () => {
    const { lars, harstad, old, rival } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);
    await linkPlayer(lars, harstad.id, noraId, old.id);
    const before = await ratings(harstad.id);

    const res = await unlinkPlayer(lars, harstad.id, noraId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ member: { userId: noraId, name: "Nora", email: NORA.email, role: "member", player: null } });
    expect((await players(harstad.id)).map((p) => [p.id, p.name, p.hidden])).toEqual([
      [old.id, "Nora B.", undefined],
      [rival.id, "Kari", undefined],
    ]);
    expect(await ratings(harstad.id)).toEqual(before);
    expect((await inLeague(harstad.id).get<Match[]>("/backend/matches")).body).toHaveLength(3);
    expect((await members(lars, harstad.id)).body.members).toContainEqual(expect.objectContaining({ userId: noraId, player: null }));

    // The admin can then give them the right player.
    expect((await createPlayer(lars, harstad.id, noraId)).body.member?.player).toMatchObject({ name: "Nora", createdForAccount: true });
  });

  it("numbers the old name when another player took it meanwhile", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const noraId = await userId(await signedUp({ ...NORA, inviteCode: harstad.inviteCode }));
    await linkPlayer(lars, harstad.id, noraId, old.id);
    await inLeague(harstad.id, lars).post("/backend/players", { name: "Nora B." });

    expect((await unlinkPlayer(lars, harstad.id, noraId)).status).toBe(200);

    expect((await players(harstad.id)).find((p) => p.id === old.id)?.name).toBe("Nora B. 2");
  });

  it("keeps the name of the player made at join, which has none from before", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const noraId = await userId(await signedUp({ ...NORA, inviteCode: harstad.inviteCode }));
    const joined = (await named(harstad.id, "Nora"))!;

    expect((await unlinkPlayer(lars, harstad.id, noraId)).body.member?.player).toBeNull();

    expect((await players(harstad.id)).map((p) => [p.id, p.name, p.hidden])).toEqual([[joined.id, "Nora", undefined]]);
  });

  it("changes nothing for a member with no player", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const larsId = await userId(lars);

    const res = await unlinkPlayer(lars, harstad.id, larsId);

    expect(res.status).toBe(200);
    expect(res.body.member?.player).toBeNull();
    expect(await players(harstad.id)).toEqual([]);
  });

  it("stops renaming the old player when the account is renamed", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);
    await linkPlayer(lars, harstad.id, noraId, old.id);
    await unlinkPlayer(lars, harstad.id, noraId);

    expect((await rename(nora, "Nora Berg")).status).toBe(200);

    expect((await players(harstad.id)).map((p) => p.name)).toEqual(["Nora B.", "Kari"]);
  });

  it("is for the league's admins and site admins, with the members routes' checks, behind the toggle", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);
    await linkPlayer(lars, harstad.id, noraId, old.id);

    expect((await unlinkPlayer(browser(), harstad.id, noraId)).status).toBe(401);
    expect((await unlinkPlayer(nora, harstad.id, noraId)).status).toBe(403);
    expect((await lars.send("DELETE", `/backend/leagues/${harstad.id}/members/${noraId}/player`, undefined, { Origin: "https://evil.test" })).status).toBe(403);
    expect((await unlinkPlayer(lars, harstad.id, "nobody")).status).toBe(404);
    expect((await unlinkPlayer(lars, "nowhere", noraId)).status).toBe(404);
    expect((await named(harstad.id, "Nora"))?.id).toBe(old.id);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    expect((await unlinkPlayer(lars, harstad.id, noraId)).status).toBe(404);
  });
});

describe("changing a member's player", () => {
  it("moves away from an older player with matches: it gets its old name back and keeps its matches", async () => {
    const { lars, harstad, old, rival } = await harstadWithHistory();
    const noraId = await userId(await signedUp({ ...NORA, inviteCode: harstad.inviteCode }));
    await linkPlayer(lars, harstad.id, noraId, old.id);
    const before = await ratings(harstad.id);

    const res = await linkPlayer(lars, harstad.id, noraId, rival.id);

    expect(res.status).toBe(200);
    expect(res.body.member?.player).toEqual({ id: rival.id, name: "Nora", createdForAccount: false, nameBeforeLink: "Kari" });
    expect((await players(harstad.id)).map((p) => [p.id, p.name])).toEqual([
      [old.id, "Nora B."],
      [rival.id, "Nora"],
    ]);
    expect(await ratings(harstad.id)).toEqual(before);
    expect((await inLeague(harstad.id).get<Match[]>("/backend/matches")).body).toHaveLength(3);
  });

  it("still refuses (409) when the player made by Create player has matches", async () => {
    const { lars, harstad, old, rival } = await harstadWithHistory();
    const larsId = await userId(lars);
    const made = (await createPlayer(lars, harstad.id, larsId)).body.member!.player!;
    await record(lars, harstad.id, made.id, rival.id);

    const res = await linkPlayer(lars, harstad.id, larsId, old.id);

    expect(res.status).toBe(409);
    expect((await named(harstad.id, "Nora B."))?.id).toBe(old.id);
  });

  it("gives a player linked again after its account left the name it had before the first link", async () => {
    const { lars, harstad, old } = await harstadWithHistory();
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const noraId = await userId(nora);
    await linkPlayer(lars, harstad.id, noraId, old.id);
    await removeMember(nora, harstad.id, noraId);
    await join(nora, harstad.inviteCode);
    await linkPlayer(lars, harstad.id, noraId, old.id);

    expect((await unlinkPlayer(lars, harstad.id, noraId)).status).toBe(200);

    expect((await players(harstad.id)).find((p) => p.id === old.id)?.name).toBe("Nora B.");
  });
});
