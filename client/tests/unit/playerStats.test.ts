import { describe, expect, it } from "vitest";
import { computePlayerInsights, buildHeadToHead, buildPlayerMatchups, buildPlayerStats, deriveStatsSnapshot } from "@/lib/playerStats";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import type { Match, Player } from "@/lib/types";

const NOW = Date.parse("2024-06-01T12:00:00Z");
const makePlayer = (id: number, name: string): Player => ({ id, name, seasons: {} });
const makeMatch = (id: number, playerIds: [number, number], winnerId: number, scores: [number, number], recordedAt: string): Match => ({
  id,
  playerIds,
  winnerId,
  scores,
  recordedAt,
});

// ─── buildEloTimeline (via computePlayerInsights) ───────────────────────────

describe("buildEloTimeline (via computePlayerInsights)", () => {
  const players = [makePlayer(1, "Ada"), makePlayer(2, "Babbage"), makePlayer(3, "Turing")];

  it("returns empty eloHistory when player has no matches", () => {
    const matches: Match[] = [];
    const insights = computePlayerInsights(1, players, matches, NOW);
    expect(insights?.eloHistory).toEqual([]);
  });

  it("first point is an initial marker before any match", () => {
    const matches = [
      makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T10:00:00.000Z"),
    ];

    const insights = computePlayerInsights(1, players, matches, NOW);
    const history = insights!.eloHistory;

    expect(history[0].result).toBe("initial");
    expect(history[0].matchId).toBe(-1);
    expect(history[0].rating).toBe(INITIAL_RATING);
    expect(history[0].opponentId).toBeNull();
  });

  it("timeline ratings match calculateEloRatings snapshots", () => {
    const matches = [
      makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T10:00:00.000Z"),
      makeMatch(2, [1, 2], 2, [9, 11], "2024-01-02T10:00:00.000Z"),
      makeMatch(3, [1, 2], 1, [11, 5], "2024-01-03T10:00:00.000Z"),
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);
    const insights = computePlayerInsights(1, players, matches, NOW);
    const history = insights!.eloHistory;

    // history[0] is the "initial" sentinel, so match points start at index 1
    const matchPoints = history.slice(1);
    const p1Snapshots = snapshots.filter((s) => s.playerOneId === 1 || s.playerTwoId === 1);

    expect(matchPoints).toHaveLength(p1Snapshots.length);

    matchPoints.forEach((point, i) => {
      const snapshot = p1Snapshots[i];
      const expected = snapshot.playerOneId === 1 ? snapshot.playerOneRating : snapshot.playerTwoRating;
      expect(point.rating).toBeCloseTo(expected);
    });
  });

  it("records correct opponent and result per timeline point", () => {
    const matches = [
      makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T10:00:00.000Z"),
      makeMatch(2, [1, 2], 2, [9, 11], "2024-01-02T10:00:00.000Z"),
    ];

    const insights = computePlayerInsights(1, players, matches, NOW);
    const history = insights!.eloHistory;

    const [, win, loss] = history;
    expect(win.result).toBe("win");
    expect(win.opponentId).toBe(2);
    expect(win.opponentName).toBe("Babbage");

    expect(loss.result).toBe("loss");
    expect(loss.opponentId).toBe(2);
  });

  it("only includes matches involving the tracked player", () => {
    const matches = [
      makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T10:00:00.000Z"),
      makeMatch(2, [2, 3], 2, [11, 5], "2024-01-02T10:00:00.000Z"), // player 1 not involved
      makeMatch(3, [1, 3], 3, [9, 11], "2024-01-03T10:00:00.000Z"),
    ];

    const insights = computePlayerInsights(1, players, matches, NOW);
    const matchPoints = insights!.eloHistory.slice(1); // skip initial

    // player 1 is in match 1 and 3, not match 2
    expect(matchPoints).toHaveLength(2);
    expect(matchPoints[0].matchId).toBe(1);
    expect(matchPoints[1].matchId).toBe(3);
  });

  it("rating after match against a third party is correctly affected by that match", () => {
    const matches = [
      makeMatch(1, [2, 3], 2, [11, 5], "2024-01-01T10:00:00.000Z"), // p1 not involved
      makeMatch(2, [1, 2], 1, [11, 7], "2024-01-02T10:00:00.000Z"), // p1 wins vs boosted p2
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);
    const insights = computePlayerInsights(1, players, matches, NOW);
    const matchPoints = insights!.eloHistory.slice(1);

    const snap = snapshots.find((s) => s.matchId === 2)!;
    const expected = snap.playerOneId === 1 ? snap.playerOneRating : snap.playerTwoRating;
    expect(matchPoints[0].rating).toBeCloseTo(expected);
  });

  it("score field is oriented from the tracked player's perspective", () => {
    const matches = [
      makeMatch(1, [2, 1], 1, [7, 11], "2024-01-01T10:00:00.000Z"), // player 1 is playerTwo
    ];

    const insights = computePlayerInsights(1, players, matches, NOW);
    const point = insights!.eloHistory[1];

    // scores[0] = 7 (player 2's score), scores[1] = 11 (player 1's score)
    // from player 1's perspective: scoreFor=11, scoreAgainst=7
    expect(point.score).toEqual([11, 7]);
  });
});

// ─── buildPlayerMatchups ────────────────────────────────────────────────────

const alice: Player = { id: 1, name: "Alice", seasons: {} };
const trond: Player = { id: 2, name: "Trond", seasons: {} };
const carol: Player = { id: 3, name: "Carol", seasons: {} };
const players = [alice, trond, carol];

const matches: Match[] = [
  { id: 1, recordedAt: "2024-01-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 5] },
  { id: 2, recordedAt: "2024-01-02T00:00:00.000Z", playerIds: [1, 2], winnerId: 2, scores: [5, 11] },
  { id: 3, recordedAt: "2024-01-03T00:00:00.000Z", playerIds: [1, 3], winnerId: 1, scores: [11, 8] },
];

describe("buildPlayerMatchups", () => {
  it("tracks wins and losses per opponent", () => {
    const matchups = buildPlayerMatchups(1, matches);
    expect(matchups["2"]).toEqual({ wins: 1, losses: 1, lastPlayedAt: "2024-01-02T00:00:00.000Z", lastMatchId: 2 });
    expect(matchups["3"]).toEqual({ wins: 1, losses: 0, lastPlayedAt: "2024-01-03T00:00:00.000Z", lastMatchId: 3 });
  });

  it("returns empty object when player has no matches", () => {
    expect(buildPlayerMatchups(99, matches)).toEqual({});
  });

  it("tracks latest match date per opponent", () => {
    const extraMatches: Match[] = [
      { id: 10, recordedAt: "2024-06-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 0] },
      { id: 11, recordedAt: "2024-03-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 2, scores: [0, 11] },
    ];
    const matchups = buildPlayerMatchups(1, extraMatches);
    expect(matchups["2"]?.lastPlayedAt).toBe("2024-06-01T00:00:00.000Z");
    expect(matchups["2"]?.lastMatchId).toBe(10);
  });
});

// ─── buildPlayerStats ───────────────────────────────────────────────────────

describe("buildPlayerStats", () => {
  it("computes correct win/loss counts", () => {
    const stats = buildPlayerStats(1, matches, players);
    expect(stats.wins).toBe(2);
    expect(stats.losses).toBe(1);
  });

  it("sets lastGame to the most recent match", () => {
    const stats = buildPlayerStats(1, matches, players);
    expect(stats.lastGame).not.toBeNull();
    expect(stats.lastGame?.matchId).toBe(3);
    expect(stats.lastGame?.didWin).toBe(true);
    expect(stats.lastGame?.opponent?.name).toBe("Carol");
    expect(stats.lastGame?.playerScore).toBe(11);
    expect(stats.lastGame?.opponentScore).toBe(8);
  });

  it("sets lastGame to null when player has no matches", () => {
    const stats = buildPlayerStats(99, matches, players);
    expect(stats.wins).toBe(0);
    expect(stats.losses).toBe(0);
    expect(stats.lastGame).toBeNull();
  });

  it("sets opponent to null when opponent is not in players list", () => {
    const unknownOpponentMatch: Match[] = [
      { id: 99, recordedAt: "2024-01-01T00:00:00.000Z", playerIds: [1, 99], winnerId: 1, scores: [11, 0] },
    ];
    const stats = buildPlayerStats(1, unknownOpponentMatch, players);
    expect(stats.lastGame?.opponent).toBeNull();
  });
});

// ─── buildHeadToHead ────────────────────────────────────────────────────────

describe("buildHeadToHead", () => {
  const getPlayerName = (id: number) => players.find((p) => p.id === id)?.name;

  it("computes correct win counts and win rates", () => {
    const result = buildHeadToHead(1, 2, matches, getPlayerName);
    expect(result.totalMatches).toBe(2);
    expect(result.playerOneWins).toBe(1);
    expect(result.playerTwoWins).toBe(1);
    expect(result.playerOneWinRate).toBe(0.5);
    expect(result.playerTwoWinRate).toBe(0.5);
  });

  it("returns zero win rates when no matches have been played", () => {
    const result = buildHeadToHead(1, 2, [], getPlayerName);
    expect(result.totalMatches).toBe(0);
    expect(result.playerOneWinRate).toBe(0);
    expect(result.playerTwoWinRate).toBe(0);
    expect(result.lastGame).toBeNull();
  });

  it("win rates sum to 1 when there are matches", () => {
    const result = buildHeadToHead(1, 2, matches, getPlayerName);
    expect(result.playerOneWinRate + result.playerTwoWinRate).toBeCloseTo(1);
  });

  it("identifies the most recent match as lastGame", () => {
    const result = buildHeadToHead(1, 2, matches, getPlayerName);
    expect(result.lastGame?.matchId).toBe(2);
    expect(result.lastGame?.winnerId).toBe(2);
    expect(result.lastGame?.winnerName).toBe("Trond");
    expect(result.lastGame?.scores).toEqual([5, 11]);
  });

  it("uses 'Unknown' for winner name when player not found", () => {
    const result = buildHeadToHead(1, 2, matches, () => undefined);
    expect(result.lastGame?.winnerName).toBe("Unknown");
  });

  it("only counts matches between the two specified players", () => {
    const result = buildHeadToHead(1, 3, matches, getPlayerName);
    expect(result.totalMatches).toBe(1);
    expect(result.playerOneWins).toBe(1);
    expect(result.playerTwoWins).toBe(0);
  });
});

// ─── deriveStatsSnapshot ────────────────────────────────────────────────────

describe("deriveStatsSnapshot", () => {
  it("aggregates wins, losses, and matchup records", () => {
    const snapshot = deriveStatsSnapshot(1, matches, players);
    expect(snapshot.matchesPlayed).toBe(3);
    expect(snapshot.wins).toBe(2);
    expect(snapshot.losses).toBe(1);
    expect(Object.keys(snapshot.matchups)).toHaveLength(2);
    expect(snapshot.matchups["2"]?.wins).toBe(1);
    expect(snapshot.matchups["3"]?.wins).toBe(1);
  });

  it("returns zeroes for a player with no matches", () => {
    const snapshot = deriveStatsSnapshot(99, matches, players);
    expect(snapshot.matchesPlayed).toBe(0);
    expect(snapshot.wins).toBe(0);
    expect(snapshot.losses).toBe(0);
    expect(Object.keys(snapshot.matchups)).toHaveLength(0);
  });
});

// ─── Weekday and hour buckets: the league's time zone (Europe/Oslo) ──────────

describe("computePlayerInsights weekday and hour buckets", () => {
  const players = [makePlayer(1, "Ada"), makePlayer(2, "Babbage")];

  it("counts a match at 23:30 UTC on a Monday as Tuesday, hour 0, as Oslo played it", () => {
    const matches = [makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T23:30:00.000Z")];
    const insights = computePlayerInsights(1, players, matches, NOW);
    expect(insights?.dayOfWeekCounts.filter((b) => b.count > 0)).toEqual([{ day: 2, count: 1 }]);
    expect(insights?.hourlyDistribution.filter((b) => b.count > 0)).toEqual([{ hour: 0, count: 1 }]);
  });

  it("follows summer time: 22:30 UTC on a Monday in July is Tuesday 00:30 in Oslo", () => {
    const matches = [makeMatch(1, [1, 2], 1, [11, 7], "2024-07-01T22:30:00.000Z")];
    const insights = computePlayerInsights(1, players, matches, NOW);
    expect(insights?.dayOfWeekCounts.filter((b) => b.count > 0)).toEqual([{ day: 2, count: 1 }]);
    expect(insights?.hourlyDistribution.filter((b) => b.count > 0)).toEqual([{ hour: 0, count: 1 }]);
  });
});

// ─── The last-7-days form reads the `now` the caller passes ──────────────────

describe("computePlayerInsights last 7 days", () => {
  const players = [makePlayer(1, "Ada"), makePlayer(2, "Babbage")];
  const DAY = 24 * 60 * 60 * 1000;
  const at = (ms: number) => new Date(ms).toISOString();
  const matches = [
    makeMatch(1, [1, 2], 1, [11, 7], at(NOW - 8 * DAY)),
    makeMatch(2, [1, 2], 2, [5, 11], at(NOW - 6 * DAY)),
    makeMatch(3, [1, 2], 1, [11, 3], at(NOW - 1 * DAY)),
  ];

  it("counts matches within seven days of the given time", () => {
    const form = computePlayerInsights(1, players, matches, NOW)!.recentPerformance;
    expect(form).toMatchObject({ wins: 1, losses: 1 });
  });

  it("moves the window with `now`, not with the clock of whoever renders", () => {
    // Five days later, only the match from a day before NOW is still within seven days.
    const form = computePlayerInsights(1, players, matches, NOW + 5 * DAY)!.recentPerformance;
    expect(form).toMatchObject({ wins: 1, losses: 0 });
  });
});
