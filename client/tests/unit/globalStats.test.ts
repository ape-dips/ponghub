import { describe, expect, it } from "vitest";
import { computeGlobalStats } from "@/lib/globalStats";
import type { Match, Player } from "@/lib/types";

const makePlayers = (): Player[] => [
  { id: 1, name: "Alice", seasons: {} },
  { id: 2, name: "Trond", seasons: {} },
  { id: 3, name: "Carol", seasons: {} },
];

const makeMatch = (
  id: number,
  p1: number,
  p2: number,
  winnerId: number,
  scores: [number, number],
  recordedAt: string,
): Match => ({
  id,
  recordedAt,
  playerIds: [p1, p2],
  winnerId,
  scores,
});

describe("computeGlobalStats — empty matches", () => {
  it("returns all null fields when matches array is empty", () => {
    const result = computeGlobalStats(makePlayers(), []);

    expect(result.highestEloEver).toBeNull();
    expect(result.biggestSingleGain).toBeNull();
    expect(result.mostLopsidedWin).toBeNull();
    expect(result.longestWinStreak).toBeNull();
    expect(result.mostPlayedMatchup).toBeNull();
    expect(result.mostActivePlayer).toBeNull();
    expect(result.mostUpsets).toBeNull();
  });
});

describe("computeGlobalStats — 2 matches", () => {
  const players = makePlayers();
  const matches: Match[] = [
    makeMatch(1, 1, 2, 1, [11, 3], "2024-01-01T10:00:00.000Z"),
    makeMatch(2, 1, 3, 3, [5, 11], "2024-01-02T10:00:00.000Z"),
  ];

  it("highestEloEver is not null and has a playerName and elo", () => {
    const result = computeGlobalStats(players, matches);

    expect(result.highestEloEver).not.toBeNull();
    expect(typeof result.highestEloEver!.playerName).toBe("string");
    expect(result.highestEloEver!.elo).toBeGreaterThan(0);
  });

  it("mostActivePlayer is Alice with 2 matches", () => {
    const result = computeGlobalStats(players, matches);

    expect(result.mostActivePlayer).not.toBeNull();
    expect(result.mostActivePlayer!.playerName).toBe("Alice");
    expect(result.mostActivePlayer!.matchCount).toBe(2);
  });

  it("mostLopsidedWin has score string with en-dash separator", () => {
    const result = computeGlobalStats(players, matches);

    expect(result.mostLopsidedWin).not.toBeNull();
    // Score should be "11–3" (match 1, diff=8) not "5–11" (diff=6)
    expect(result.mostLopsidedWin!.score).toBe("11–3");
    expect(result.mostLopsidedWin!.winnerName).toBe("Alice");
    expect(result.mostLopsidedWin!.loserName).toBe("Trond");
  });
});

describe("computeGlobalStats — streak scenario", () => {
  const players = makePlayers();
  const matches: Match[] = [
    makeMatch(1, 1, 2, 1, [11, 7], "2024-01-01T10:00:00.000Z"),
    makeMatch(2, 1, 3, 1, [11, 5], "2024-01-02T10:00:00.000Z"),
    makeMatch(3, 1, 2, 1, [11, 9], "2024-01-03T10:00:00.000Z"),
    makeMatch(4, 2, 3, 2, [11, 4], "2024-01-04T10:00:00.000Z"),
    makeMatch(5, 2, 1, 2, [11, 6], "2024-01-05T10:00:00.000Z"),
  ];

  it("longestWinStreak is Alice with 3 consecutive wins", () => {
    const result = computeGlobalStats(players, matches);

    expect(result.longestWinStreak).not.toBeNull();
    expect(result.longestWinStreak!.playerName).toBe("Alice");
    expect(result.longestWinStreak!.count).toBe(3);
  });
});

describe("computeGlobalStats — upset scenario", () => {
  const players: Player[] = [
    { id: 1, name: "Alice", seasons: {} },
    { id: 2, name: "Trond", seasons: {} },
  ];

  it("mostUpsets counts Trond when Trond beats higher-rated Alice repeatedly", () => {
    // Alice wins first 3 to build rating advantage, then Trond upsets twice
    const matches: Match[] = [
      makeMatch(1, 1, 2, 1, [11, 5], "2024-01-01T10:00:00.000Z"),
      makeMatch(2, 1, 2, 1, [11, 7], "2024-01-02T10:00:00.000Z"),
      makeMatch(3, 1, 2, 1, [11, 3], "2024-01-03T10:00:00.000Z"),
      // Now Alice has higher ELO — Trond winning is an upset
      makeMatch(4, 1, 2, 2, [9, 11], "2024-01-04T10:00:00.000Z"),
      makeMatch(5, 1, 2, 2, [7, 11], "2024-01-05T10:00:00.000Z"),
    ];

    const result = computeGlobalStats(players, matches);

    expect(result.mostUpsets).not.toBeNull();
    expect(result.mostUpsets!.playerName).toBe("Trond");
    expect(result.mostUpsets!.upsetCount).toBe(2);
  });

  it("mostUpsets is null when there are no upsets (lower-rated never wins)", () => {
    // Alice always wins — no upsets ever
    const matches: Match[] = [
      makeMatch(1, 1, 2, 1, [11, 5], "2024-01-01T10:00:00.000Z"),
      makeMatch(2, 1, 2, 1, [11, 7], "2024-01-02T10:00:00.000Z"),
    ];

    const result = computeGlobalStats(players, matches);

    // First match: both equal rating, not an upset (winner not lower)
    expect(result.mostUpsets).toBeNull();
  });
});
