import { describe, expect, it, vi } from "vitest";
import { anonymous, login } from "./harness/api";
import { createLeague, signedUp, siteAdmin } from "./harness/leagues";
import { inLeague } from "./harness/leagueRoutes";
import { addPlayers, recordWin } from "./harness/scenario";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import type { Player } from "@/lib/types";

// The combined Leaderboard (#333): every league's players in one table, each with
// the rating from their own league's active season. Public, behind the toggle.

type Row = {
  id: number;
  name: string;
  rank: number;
  rating: number;
  played: number;
  wins: number;
  losses: number;
  league: { id: string; name: string };
};
type Body = { rows?: Row[]; error?: string };

const toggleOff = () => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
  resetFeatureToggleCache();
};

/** A league's own ratings, from its players route. */
async function leagueRatings(leagueId: string): Promise<Map<string, number>> {
  const players = (await inLeague(leagueId).get<Player[]>("/backend/players")).body;
  // One season each here: the legacy league has none stored (season 0), new leagues start season 1.
  return new Map(players.map((p) => [p.name, Object.values(p.seasons)[0]?.finalElo as number]));
}

/** Scranton (Jim beat Dwight twice), Stamford (Karen beat Andy once, Pam never played) and the legacy league (Ida beat Ola). */
async function threeLeagues() {
  const michael = await siteAdmin();
  const scrantonLeague = await createLeague(michael, { name: "Scranton" });
  const stamfordLeague = await createLeague(michael, { name: "Stamford" });
  const scranton = inLeague(scrantonLeague.id, michael);
  const stamford = inLeague(stamfordLeague.id, michael);
  const add = async (league: typeof scranton, ...names: string[]) => {
    const ids: Record<string, number> = {};
    for (const name of names) ids[name] = (await league.post<Player>("/backend/players", { name })).body.id;
    return ids;
  };
  const win = (league: typeof scranton, winnerId: number, loserId: number, scores: [number, number]) =>
    league.post("/backend/matches", { playerOneId: winnerId, playerTwoId: loserId, winnerId, scores });

  const s = await add(scranton, "Jim", "Dwight");
  await win(scranton, s.Jim, s.Dwight, [11, 7]);
  await win(scranton, s.Jim, s.Dwight, [11, 9]);
  const t = await add(stamford, "Karen", "Andy", "Pam");
  await win(stamford, t.Karen, t.Andy, [11, 2]);
  const api = await login();
  const l = await addPlayers(api, "Ida", "Ola");
  await recordWin(api, l.Ida, l.Ola, [11, 3]);
  return { scranton: scrantonLeague, stamford: stamfordLeague, ids: { ...s, ...t, ...l } };
}

describe("GET /backend/leaderboard", () => {
  it("lists every league's players, each with their own league's rating and record", async () => {
    const { scranton, stamford } = await threeLeagues();
    const res = await anonymous.get<Body>("/backend/leaderboard");
    expect(res.status).toBe(200);
    const rows = res.body.rows!;

    const own = new Map([
      [scranton.id, await leagueRatings(scranton.id)],
      [stamford.id, await leagueRatings(stamford.id)],
      ["legacy", await leagueRatings("legacy")],
    ]);
    expect(rows.map((r) => [r.name, r.league.name]).sort()).toEqual(
      [
        ["Andy", "Stamford"],
        ["Dwight", "Scranton"],
        ["Ida", "Tromsø"],
        ["Jim", "Scranton"],
        ["Karen", "Stamford"],
        ["Ola", "Tromsø"],
      ].sort(),
    );
    for (const row of rows) {
      expect(row.rating).toBe(own.get(row.league.id)!.get(row.name));
    }
    const jim = rows.find((r) => r.name === "Jim")!;
    expect(jim).toMatchObject({ played: 2, wins: 2, losses: 0, league: { id: scranton.id, name: "Scranton" } });
    expect(rows.find((r) => r.name === "Ida")!.league).toEqual({ id: "legacy", name: "Tromsø" });
  });

  it("ranks the combined table by rating, highest first", async () => {
    await threeLeagues();
    const rows = (await anonymous.get<Body>("/backend/leaderboard")).body.rows!;
    const ratings = rows.map((r) => r.rating);
    expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
    expect(rows[0].rank).toBe(1);
    expect(rows.map((r) => r.rank)).toEqual([...rows.map((r) => r.rank)].sort((a, b) => a - b));
  });

  it("keeps players with the same id in different leagues apart", async () => {
    const { ids, scranton, stamford } = await threeLeagues();
    // Each league numbers its own players from 1.
    expect(ids.Jim).toBe(ids.Karen);
    const rows = (await anonymous.get<Body>("/backend/leaderboard")).body.rows!;
    const firstPlayers = rows.filter((r) => r.id === ids.Jim);
    expect(firstPlayers.map((r) => `${r.name} ${r.league.id}`).sort()).toEqual(
      [`Ida legacy`, `Jim ${scranton.id}`, `Karen ${stamford.id}`].sort(),
    );
  });

  it("leaves out players with no matches in their league's active season", async () => {
    await threeLeagues();
    const rows = (await anonymous.get<Body>("/backend/leaderboard")).body.rows!;
    expect(rows.map((r) => r.name)).not.toContain("Pam");
  });

  it("shows a league's new name and keeps a member's session out of it", async () => {
    const michael = await siteAdmin();
    const harstad = await createLeague(michael, { name: "Harstad" });
    const league = inLeague(harstad.id, michael);
    const one = (await league.post<Player>("/backend/players", { name: "Siri" })).body.id;
    const two = (await league.post<Player>("/backend/players", { name: "Tor" })).body.id;
    await league.post("/backend/matches", { playerOneId: one, playerTwoId: two, winnerId: one, scores: [11, 4] });
    await michael.send("PATCH", `/backend/leagues/${harstad.id}`, { name: "Harstad BTK" });

    const member = await signedUp({ email: "ny@harstad.test", name: "Ny", inviteCode: harstad.inviteCode });
    const rows = (await member.get<Body>("/backend/leaderboard")).body.rows!;
    expect(rows.map((r) => [r.name, r.league.name])).toEqual([
      ["Siri", "Harstad BTK"],
      ["Tor", "Harstad BTK"],
    ]);
  });

  it("is empty when nobody has played", async () => {
    const res = await anonymous.get<Body>("/backend/leaderboard");
    expect(res.status).toBe(200);
    expect(res.body.rows).toEqual([]);
  });

  it("answers 404 with the accounts toggle off", async () => {
    toggleOff();
    expect((await anonymous.get<Body>("/backend/leaderboard")).status).toBe(404);
  });
});
