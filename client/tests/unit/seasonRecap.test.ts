import { describe, expect, it } from "vitest";
import { computeSeasonRecap } from "@/lib/seasonRecap";
import type { Match, Player } from "@/lib/types";

const players: Player[] = [
  { id: 1, name: "Alice", seasons: {} },
  { id: 2, name: "Trond", seasons: {} },
  { id: 3, name: "Charlie", seasons: {} },
];

const baseMatch = (
  id: number,
  p1: number,
  p2: number,
  winner: number,
  recordedAt: string,
  scores: [number, number] = [11, 7],
): Match => ({
  id,
  recordedAt,
  playerIds: [p1, p2],
  winnerId: winner,
  scores,
});

describe("computeSeasonRecap", () => {
  it("returns all nulls when there are no players", () => {
    const result = computeSeasonRecap([], [], null);
    expect(result).toEqual({
      biggestClimber: null,
      biggestFaller: null,
      mostActive: null,
      biggestUpset: null,
    });
  });

  it("returns all nulls when there are no matches", () => {
    const result = computeSeasonRecap(players, [], null);
    expect(result).toEqual({
      biggestClimber: null,
      biggestFaller: null,
      mostActive: null,
      biggestUpset: null,
    });
  });

  it("returns a biggestClimber when a player wins multiple matches", () => {
    const matches: Match[] = [
      baseMatch(1, 1, 2, 1, "2024-06-01T10:00:00Z"),
      baseMatch(2, 1, 3, 1, "2024-06-02T10:00:00Z"),
      baseMatch(3, 2, 3, 2, "2024-06-03T10:00:00Z"),
    ];
    const result = computeSeasonRecap(players, matches, null);
    expect(result.biggestClimber).not.toBeNull();
    expect(result.biggestClimber?.name).toBe("Alice");
    expect(result.biggestClimber?.delta).toBeGreaterThan(0);
  });

  it("returns a biggestFaller when a player loses multiple matches", () => {
    const matches: Match[] = [
      baseMatch(1, 1, 3, 1, "2024-06-01T10:00:00Z"),
      baseMatch(2, 2, 3, 2, "2024-06-02T10:00:00Z"),
      baseMatch(3, 1, 3, 1, "2024-06-03T10:00:00Z"),
    ];
    const result = computeSeasonRecap(players, matches, null);
    expect(result.biggestFaller).not.toBeNull();
    expect(result.biggestFaller?.name).toBe("Charlie");
    expect(result.biggestFaller?.delta).toBeLessThan(0);
  });

  it("returns mostActive as the player with the highest match count", () => {
    const matches: Match[] = [
      baseMatch(1, 1, 2, 1, "2024-06-01T10:00:00Z"),
      baseMatch(2, 1, 3, 1, "2024-06-02T10:00:00Z"),
      baseMatch(3, 2, 3, 2, "2024-06-03T10:00:00Z"),
    ];
    const result = computeSeasonRecap(players, matches, null);
    // Alice played 2, Trond played 2, Charlie played 2 — but Alice played first so she wins tiebreak?
    // Actually all played 2 games here. Alice (1) appears in matches 1 and 2 = 2 games.
    expect(result.mostActive).not.toBeNull();
    expect(result.mostActive?.matchCount).toBeGreaterThanOrEqual(2);
  });

  it("only counts season matches for mostActive when seasonStartDate is provided", () => {
    const matches: Match[] = [
      // Pre-season: Trond plays a lot
      baseMatch(1, 1, 2, 2, "2024-05-01T10:00:00Z"),
      baseMatch(2, 2, 3, 2, "2024-05-02T10:00:00Z"),
      baseMatch(3, 2, 1, 2, "2024-05-03T10:00:00Z"),
      // In-season: Alice plays more
      baseMatch(4, 1, 3, 1, "2024-06-01T10:00:00Z"),
      baseMatch(5, 1, 2, 1, "2024-06-02T10:00:00Z"),
      baseMatch(6, 1, 3, 1, "2024-06-03T10:00:00Z"),
    ];
    const result = computeSeasonRecap(players, matches, "2024-06-01T00:00:00Z");
    expect(result.mostActive?.name).toBe("Alice");
    expect(result.mostActive?.matchCount).toBe(3);
  });

  it("returns biggestUpset when a lower-rated player beats a higher-rated one", () => {
    // Give Trond a huge head start, then Charlie (low-rated) beats him
    const matches: Match[] = [
      // Trond wins many pre-season to boost his ELO
      baseMatch(1, 2, 1, 2, "2024-05-01T10:00:00Z", [11, 2]),
      baseMatch(2, 2, 3, 2, "2024-05-02T10:00:00Z", [11, 2]),
      baseMatch(3, 2, 1, 2, "2024-05-03T10:00:00Z", [11, 2]),
      baseMatch(4, 2, 3, 2, "2024-05-04T10:00:00Z", [11, 2]),
      // Season starts: Charlie (low ELO) beats Trond (high ELO)
      baseMatch(5, 3, 2, 3, "2024-06-01T10:00:00Z", [11, 9]),
    ];
    const result = computeSeasonRecap(players, matches, "2024-06-01T00:00:00Z");
    expect(result.biggestUpset).not.toBeNull();
    expect(result.biggestUpset?.winnerName).toBe("Charlie");
    expect(result.biggestUpset?.loserName).toBe("Trond");
  });

  it("biggestUpset score is formatted as winnerScore–loserScore", () => {
    const matches: Match[] = [
      baseMatch(1, 2, 1, 2, "2024-05-01T10:00:00Z", [11, 2]),
      baseMatch(2, 2, 3, 2, "2024-05-02T10:00:00Z", [11, 2]),
      baseMatch(3, 3, 2, 3, "2024-06-01T10:00:00Z", [11, 8]),
    ];
    const result = computeSeasonRecap(players, matches, "2024-06-01T00:00:00Z");
    expect(result.biggestUpset?.score).toBe("11–8");
  });

  it("respects seasonStartDate for ELO delta computation", () => {
    // Pre-season Alice wins, in-season Trond wins — biggestClimber should be Trond
    const matches: Match[] = [
      baseMatch(1, 1, 2, 1, "2024-05-01T10:00:00Z"),
      baseMatch(2, 1, 3, 1, "2024-05-02T10:00:00Z"),
      // Season starts
      baseMatch(3, 2, 1, 2, "2024-06-01T10:00:00Z"),
      baseMatch(4, 2, 3, 2, "2024-06-02T10:00:00Z"),
      baseMatch(5, 2, 1, 2, "2024-06-03T10:00:00Z"),
    ];
    const result = computeSeasonRecap(players, matches, "2024-06-01T00:00:00Z");
    expect(result.biggestClimber?.name).toBe("Trond");
  });

  it("ranks are based on ELO position", () => {
    const matches: Match[] = [
      baseMatch(1, 1, 2, 1, "2024-06-01T10:00:00Z"),
      baseMatch(2, 1, 2, 1, "2024-06-02T10:00:00Z"),
    ];
    const result = computeSeasonRecap(players, matches, null);
    expect(result.biggestClimber?.toRank).toBe(1);
    expect(result.biggestFaller?.toRank).toBeGreaterThan(1);
  });

  it("ranks the same players as the Leaderboard: only those with a match", () => {
    // Charlie has no match, so the table has two rows and Trond is last at #2, not #3.
    const matches: Match[] = [
      baseMatch(1, 1, 2, 1, "2024-06-01T10:00:00Z"),
      baseMatch(2, 1, 2, 1, "2024-06-02T10:00:00Z"),
    ];
    const result = computeSeasonRecap(players, matches, null);
    expect(result.biggestClimber).toMatchObject({ name: "Alice", toRank: 1 });
    expect(result.biggestFaller).toMatchObject({ name: "Trond", toRank: 2 });
  });

  it("ranks before the window among the players who had played by then", () => {
    // Before June, only Alice and Trond had played: Trond was #2 of 2. Charlie
    // arrives in June and climbs past him.
    const matches: Match[] = [
      baseMatch(1, 1, 2, 1, "2024-05-01T10:00:00Z"),
      baseMatch(2, 3, 2, 3, "2024-06-01T10:00:00Z", [11, 0]),
      baseMatch(3, 3, 2, 3, "2024-06-02T10:00:00Z", [11, 0]),
    ];
    const result = computeSeasonRecap(players, matches, "2024-06-01T00:00:00Z");
    expect(result.biggestFaller).toMatchObject({ name: "Trond", fromRank: 2, toRank: 3 });
    // Charlie had no rank before the window.
    expect(result.biggestClimber).toMatchObject({ name: "Charlie", fromRank: null, toRank: 1 });
  });
});
