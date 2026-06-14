import { describe, expect, it } from "vitest";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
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
