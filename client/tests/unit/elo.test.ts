import { describe, expect, it } from "vitest";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import type { MatchRecord, Player } from "@/lib/types";

describe("elo ratings", () => {
  it("returns initial rating when no matches exist", () => {
    const players: Player[] = [
      { id: 1, name: "Ada", seasons: {}, achievement_unlocked: [], achievements: [] },
      { id: 2, name: "Babbage", seasons: {}, achievement_unlocked: [], achievements: [] },
    ];

    const ratings = calculateEloRatings(players, [] as MatchRecord[]);

    expect(ratings.get(1)).toBe(INITIAL_RATING);
    expect(ratings.get(2)).toBe(INITIAL_RATING);
  });

  it("adjusts ratings after a match", () => {
    const players: Player[] = [
      { id: 1, name: "Ada", seasons: {}, achievement_unlocked: [], achievements: [] },
      { id: 2, name: "Babbage", seasons: {}, achievement_unlocked: [], achievements: [] },
    ];

    const matches: MatchRecord[] = [
      {
        id: 1,
        played_at: new Date().toISOString(),
        players: [1, 2],
        winner: 1,
        scores: [11, 7],
      },
    ];

    const ratings = calculateEloRatings(players, matches);

    expect(ratings.get(1)).toBeGreaterThan(INITIAL_RATING);
    expect(ratings.get(2)).toBeLessThan(INITIAL_RATING);
  });
});
