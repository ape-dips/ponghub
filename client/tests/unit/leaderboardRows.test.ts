import { describe, expect, it } from "vitest";
import { buildLeaderboardRows, filterLeaderboard } from "@/lib/leaderboardRows";
import { makeMatch, makePlayers } from "../fixtures/builders";

const DAY = 86_400_000;
const NOW = Date.parse("2026-06-30T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString();

// Ada > Bo > Cy > Di by ELO. Di has no match, so she isn't on the board.
const players = makePlayers("Ada", "Bo", "Cy", "Di");
const matches = [
  makeMatch({ id: 1, playerIds: [1, 2], winnerId: 1, recordedAt: daysAgo(1) }),
  makeMatch({ id: 2, playerIds: [2, 3], winnerId: 2, recordedAt: daysAgo(30) }),
];
const ratings = new Map([
  [1, 460],
  [2, 420.2],
  [3, 380],
  [4, 400],
]);

const build = (ratingByPlayer = ratings) =>
  buildLeaderboardRows({
    players,
    matches,
    ratingByPlayer,
    ratingWeekAgoByPlayer: new Map([[1, 430]]),
    initialRating: 400,
    tournamentWinnerId: null,
  });

const options = { placementRulesActive: true, lastPlayedCutoff: NOW - 14 * DAY };

describe("buildLeaderboardRows", () => {
  it("lists players with a match, ranked by ELO", () => {
    expect(build().map((r) => [r.name, r.rank])).toEqual([
      ["Ada", 1],
      ["Bo", 2],
      ["Cy", 3],
    ]);
  });

  it("gives equal shown ELOs the same rank", () => {
    const tied = new Map([
      [1, 460],
      [2, 420.2],
      [3, 419.8],
    ]);
    expect(build(tied).map((r) => r.rank)).toEqual([1, 2, 2]);
  });

  it("counts each player's record, last match and 7-day change", () => {
    const [ada, bo] = build();
    expect(ada).toMatchObject({ played: 1, wins: 1, losses: 0, winRate: 1, eloDelta7d: 30, lastPlayedAt: daysAgo(1) });
    expect(bo).toMatchObject({ played: 2, wins: 1, losses: 1, winRate: 0.5, uniqueOpponents: 2, recentForm: [true, false] });
  });
});

describe("hidden players (#332)", () => {
  it("leaves a hidden player off and ranks the rest without them, keeping their matches in the others' records", () => {
    const rows = buildLeaderboardRows({
      players: players.map((p) => (p.name === "Bo" ? { ...p, hidden: true as const } : p)),
      matches,
      ratingByPlayer: ratings,
      ratingWeekAgoByPlayer: new Map(),
      initialRating: 400,
      tournamentWinnerId: null,
    });
    expect(rows.map((r) => [r.name, r.rank, r.played])).toEqual([
      ["Ada", 1, 1],
      ["Cy", 2, 1],
    ]);
  });
});

describe("filterLeaderboard", () => {
  it("shows everyone, nothing hidden, with no filter on", () => {
    const { rows, hiddenCount } = filterLeaderboard(build(), { hideInactive: false, hidePlacement: false }, options);
    expect(rows.map((r) => r.name)).toEqual(["Ada", "Bo", "Cy"]);
    expect(hiddenCount).toBe(0);
  });

  it("keeps each player's rank when inactive players are hidden", () => {
    // Cy last played 30 days ago; Bo played Ada yesterday.
    const { rows, hiddenCount } = filterLeaderboard(build(), { hideInactive: true, hidePlacement: false }, options);
    expect(rows.map((r) => [r.name, r.rank])).toEqual([
      ["Ada", 1],
      ["Bo", 2],
    ]);
    expect(hiddenCount).toBe(1);
  });

  it("hides players in placement only while the placement rules are on", () => {
    const everyoneInPlacement = { hideInactive: false, hidePlacement: true };
    expect(filterLeaderboard(build(), everyoneInPlacement, options)).toEqual({ rows: [], hiddenCount: 3 });
    expect(
      filterLeaderboard(build(), everyoneInPlacement, { ...options, placementRulesActive: false }).hiddenCount,
    ).toBe(0);
  });
});
