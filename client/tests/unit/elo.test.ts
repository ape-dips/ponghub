import { describe, expect, it } from "vitest";
import { calculateEloRatings, getAdjustedKFactor, getMarginMultiplier, INITIAL_RATING } from "@/lib/elo";
import type { Match, Player } from "@/lib/types";

describe("elo ratings", () => {
  it("returns initial rating when no matches exist", () => {
    const players: Player[] = [
      { id: 1, name: "Ada", seasons: {} },
      { id: 2, name: "Babbage", seasons: {} },
    ];

    const ratings = calculateEloRatings(players, [] as Match[]);

    expect(ratings.get(1)).toBe(INITIAL_RATING);
    expect(ratings.get(2)).toBe(INITIAL_RATING);
  });

  it("adjusts ratings after a match", () => {
    const players: Player[] = [
      { id: 1, name: "Ada", seasons: {} },
      { id: 2, name: "Babbage", seasons: {} },
    ];

    const matches: Match[] = [
      {
        id: 1,
        recordedAt: new Date().toISOString(),
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 7],
      },
    ];

    const ratings = calculateEloRatings(players, matches);

    expect(ratings.get(1)).toBeGreaterThan(INITIAL_RATING);
    expect(ratings.get(2)).toBeLessThan(INITIAL_RATING);
  });
});

describe("calculateEloRatings with snapshots", () => {
  const players: Player[] = [
    { id: 1, name: "Ada", seasons: {} },
    { id: 2, name: "Babbage", seasons: {} },
  ];

  it("returns empty snapshots when no matches exist", () => {
    const { ratings, snapshots } = calculateEloRatings(players, [] as Match[], undefined, true);

    expect(ratings.get(1)).toBe(INITIAL_RATING);
    expect(snapshots).toHaveLength(0);
  });

  it("returns one snapshot per match", () => {
    const matches: Match[] = [
      {
        id: 1,
        recordedAt: "2024-01-01T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 7],
      },
      {
        id: 2,
        recordedAt: "2024-01-02T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 2,
        scores: [11, 9],
      },
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);

    expect(snapshots).toHaveLength(2);
  });

  it("snapshot matchId matches the match", () => {
    const matches: Match[] = [
      {
        id: 42,
        recordedAt: "2024-01-01T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 5],
      },
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);

    expect(snapshots[0].matchId).toBe(42);
  });

  it("snapshot winner rating increases and loser rating decreases", () => {
    const matches: Match[] = [
      {
        id: 1,
        recordedAt: "2024-01-01T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 7],
      },
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);

    expect(snapshots[0].playerOneRating).toBeGreaterThan(INITIAL_RATING);
    expect(snapshots[0].playerTwoRating).toBeLessThan(INITIAL_RATING);
  });

  it("snapshot ratings match the final ratings map after last match", () => {
    const matches: Match[] = [
      {
        id: 1,
        recordedAt: "2024-01-01T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 7],
      },
      {
        id: 2,
        recordedAt: "2024-01-02T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 2,
        scores: [11, 9],
      },
    ];

    const { ratings, snapshots } = calculateEloRatings(players, matches, undefined, true);

    const lastSnapshot = snapshots[snapshots.length - 1];
    expect(lastSnapshot.playerOneRating).toBeCloseTo(ratings.get(1)!);
    expect(lastSnapshot.playerTwoRating).toBeCloseTo(ratings.get(2)!);
  });

  it("snapshots record intermediate state (player 1 rating mid-sequence)", () => {
    const matches: Match[] = [
      {
        id: 1,
        recordedAt: "2024-01-01T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 5],
      },
      {
        id: 2,
        recordedAt: "2024-01-02T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 2,
        scores: [11, 5],
      },
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);

    // After match 1, player 1 should be above initial
    expect(snapshots[0].playerOneRating).toBeGreaterThan(INITIAL_RATING);
    // After match 2, player 1 should have gone back down
    expect(snapshots[1].playerOneRating).toBeLessThan(snapshots[0].playerOneRating);
  });

  it("snapshots are ordered chronologically regardless of input order", () => {
    const matches: Match[] = [
      {
        id: 2,
        recordedAt: "2024-01-02T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 2,
        scores: [11, 9],
      },
      {
        id: 1,
        recordedAt: "2024-01-01T10:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 5],
      },
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);

    expect(snapshots[0].matchId).toBe(1);
    expect(snapshots[1].matchId).toBe(2);
  });

  it("is backwards-compatible: without includeSnapshots returns a plain Map", () => {
    const matches: Match[] = [
      {
        id: 1,
        recordedAt: new Date().toISOString(),
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 7],
      },
    ];

    const result = calculateEloRatings(players, matches);

    expect(result).toBeInstanceOf(Map);
    expect((result as Map<number, number>).get(1)).toBeGreaterThan(INITIAL_RATING);
  });
});

// Exact values, hand-computed. Direction-only assertions ("winner goes up")
// pass even when the formula or K-factor changes; these don't.
describe("rating formula exact values", () => {
  const config = { initialRating: 1000, baseCoefficient: 32, minMargin: 2, maxMargin: 11 };
  const pair = [
    { id: 1, name: "A", seasons: {} },
    { id: 2, name: "B", seasons: {} },
  ];

  it.each([
    [[11, 9], 1],
    [[11, 10], 1], // below minMargin clamps up to it
    [[12, 10], 1],
    [[11, 7], 1 + 0.5 * (2 / 9)],
    [[11, 0], 1.5],
    [[21, 0], 1.5], // above maxMargin clamps down to it
    [[0, 0], 1],
  ] as [[number, number], number][])("margin multiplier for %j is %d", (scores, expected) => {
    expect(getMarginMultiplier(scores, config)).toBeCloseTo(expected, 10);
  });

  it("scales K by the margin multiplier", () => {
    expect(getAdjustedKFactor([11, 0], config)).toBeCloseTo(48, 10);
    expect(getAdjustedKFactor([11, 9], config)).toBeCloseTo(32, 10);
  });

  it("moves equal-rated players by K/2 times the multiplier", () => {
    const ratings = calculateEloRatings(
      pair,
      [{ id: 1, recordedAt: "2024-01-01T10:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 7] }],
      config,
    );
    const delta = 16 * (1 + 0.5 * (2 / 9));
    expect(ratings.get(1)).toBeCloseTo(1000 + delta, 10);
    expect(ratings.get(2)).toBeCloseTo(1000 - delta, 10);
  });

  it("replays backdated matches by recordedAt, not by id", () => {
    // Match 2 was entered later but backdated to before match 1.
    const matches: Match[] = [
      { id: 1, recordedAt: "2024-01-02T10:00:00.000Z", playerIds: [1, 2], winnerId: 2, scores: [5, 11] },
      { id: 2, recordedAt: "2024-01-01T10:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 9] },
    ];
    const { ratings, snapshots } = calculateEloRatings(pair, matches, config, true);
    expect(snapshots.map((s) => s.matchId)).toEqual([2, 1]);

    // Match 2 first: A 1000 -> 1016. Then B (984) beats A (1016) 11-5.
    const afterFirst = 1016;
    const expectedB = 1 / (1 + 10 ** ((afterFirst - 984) / 400));
    const k = 32 * (1 + 0.5 * (4 / 9));
    expect(ratings.get(2)).toBeCloseTo(984 + k * (1 - expectedB), 10);
  });
});
