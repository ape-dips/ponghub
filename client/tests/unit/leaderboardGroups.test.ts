import { describe, expect, it } from "vitest";
import { LEAGUE_TOP, boardsToShow, leagueSections, type LeagueBoard } from "@/lib/leaderboardGroups";
import type { LeaderboardRowData } from "@/lib/leaderboardRows";

// All leagues grouped by league (#426): each league's own ranks, its top 5 and
// your row when you're further down, your own leagues first.

const TROMSO = { id: "legacy", name: "Tromsø" };
const OSLO = { id: "oslo1", name: "Oslo" };
const BERGEN = { id: "bergen1", name: "Bergen" };

function row(id: number, rank: number, league: { id: string; name: string }): LeaderboardRowData {
  return {
    id,
    name: `Player ${league.id} ${id}`,
    rank,
    rating: 1000 - rank,
    played: 10,
    wins: 5,
    losses: 5,
    uniqueOpponents: 5,
    winRate: 0.5,
    currentWinStreak: 0,
    lastPlayedAt: null,
    tournamentWinner: false,
    eloDelta7d: 0,
    recentForm: [],
    league,
  };
}

/** A league whose players have ids 1..count, ranked 1..count. */
function board(league: { id: string; name: string }, count: number): LeagueBoard {
  return {
    league: { ...league, mmrConfig: null },
    rows: Array.from({ length: count }, (_, i) => row(i + 1, i + 1, league)),
    hiddenCount: 0,
    seasonStatus: null,
  };
}

const shownIds = (rows: LeaderboardRowData[]) => rows.map((r) => r.id);

describe("leagueSections", () => {
  it("shows a league's top 5", () => {
    expect(LEAGUE_TOP).toBe(5);
    const [section] = leagueSections([board(TROMSO, 9)], null);
    expect(shownIds(section.shown)).toEqual([1, 2, 3, 4, 5]);
    expect(section.rows).toHaveLength(9);
  });

  it("adds your row after the top 5 when you're further down, with your rank in that league", () => {
    const [section] = leagueSections([board(TROMSO, 9)], [{ leagueId: TROMSO.id, playerId: 8 }]);
    expect(shownIds(section.shown)).toEqual([1, 2, 3, 4, 5, 8]);
    expect(section.shown.at(-1)?.rank).toBe(8);
  });

  it("adds nothing when your row is already in the top 5", () => {
    const [section] = leagueSections([board(TROMSO, 9)], [{ leagueId: TROMSO.id, playerId: 3 }]);
    expect(shownIds(section.shown)).toEqual([1, 2, 3, 4, 5]);
  });

  it("only counts your player in the league it belongs to", () => {
    // Player 8 in Oslo is someone else: your player 8 plays in Tromsø.
    const sections = leagueSections([board(TROMSO, 9), board(OSLO, 9)], [{ leagueId: TROMSO.id, playerId: 8 }]);
    expect(sections.map((s) => [s.league.id, shownIds(s.shown)])).toEqual([
      [TROMSO.id, [1, 2, 3, 4, 5, 8]],
      [OSLO.id, [1, 2, 3, 4, 5]],
    ]);
  });

  it("shows every player of a league with fewer than 5, and a league with none", () => {
    const sections = leagueSections([board(OSLO, 3), board(BERGEN, 0)], null);
    expect(sections.map((s) => shownIds(s.shown))).toEqual([[1, 2, 3], []]);
  });

  it("keeps each league's own ranks: every league starts at #1", () => {
    const sections = leagueSections([board(TROMSO, 6), board(OSLO, 4)], null);
    expect(sections.map((s) => s.shown.map((r) => r.rank))).toEqual([
      [1, 2, 3, 4, 5],
      [1, 2, 3, 4],
    ]);
  });

  it("puts your own leagues first and keeps the order otherwise", () => {
    const boards = [board(TROMSO, 2), board(OSLO, 2), board(BERGEN, 2)];
    expect(leagueSections(boards, null).map((s) => s.league.id)).toEqual([TROMSO.id, OSLO.id, BERGEN.id]);
    // A league you're in without a player yet still counts as yours.
    const yours = [{ leagueId: BERGEN.id, playerId: 1 }, { leagueId: OSLO.id }];
    expect(leagueSections(boards, yours).map((s) => s.league.id)).toEqual([OSLO.id, BERGEN.id, TROMSO.id]);
  });
});

describe("boardsToShow", () => {
  const boards = [board(TROMSO, 2), board(OSLO, 2), board(BERGEN, 2)];
  const ids = (shown: LeagueBoard[]) => shown.map((b) => b.league.id);

  it("shows every league signed out", () => {
    expect(ids(boardsToShow(boards, null))).toEqual([TROMSO.id, OSLO.id, BERGEN.id]);
  });

  it("shows every league to someone signed in but in none", () => {
    expect(ids(boardsToShow(boards, []))).toEqual([TROMSO.id, OSLO.id, BERGEN.id]);
  });

  it("shows only the league of someone in one", () => {
    expect(ids(boardsToShow(boards, [{ leagueId: OSLO.id, playerId: 1 }]))).toEqual([OSLO.id]);
  });

  it("shows only your leagues, in their order, to someone in two", () => {
    const yours = [{ leagueId: BERGEN.id }, { leagueId: TROMSO.id, playerId: 2 }];
    expect(ids(boardsToShow(boards, yours))).toEqual([TROMSO.id, BERGEN.id]);
  });

  it("shows every league when none of your leagues is listed", () => {
    expect(ids(boardsToShow(boards, [{ leagueId: "gone", playerId: 1 }]))).toEqual([TROMSO.id, OSLO.id, BERGEN.id]);
  });

  it("keeps the one league there is, whoever looks", () => {
    expect(ids(boardsToShow([board(TROMSO, 2)], null))).toEqual([TROMSO.id]);
  });
});
