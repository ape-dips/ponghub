import { describe, expect, it } from "vitest";
import { computeScoresFromLoser, getWinnerAndLoser } from "@/lib/matchScores";

describe("getWinnerAndLoser", () => {
  it("returns winner=1 when p1 leads", () => {
    expect(getWinnerAndLoser(11, 9)).toEqual({ winner: 1, loserScore: 9 });
  });

  it("returns winner=2 when p2 leads", () => {
    expect(getWinnerAndLoser(8, 11)).toEqual({ winner: 2, loserScore: 8 });
  });

  it("returns null when scores are equal", () => {
    expect(getWinnerAndLoser(10, 10)).toBeNull();
  });

  it("returns null for 0-0", () => {
    expect(getWinnerAndLoser(0, 0)).toBeNull();
  });

  it("carries the correct loserScore when p1 wins by a large margin", () => {
    expect(getWinnerAndLoser(15, 3)).toEqual({ winner: 1, loserScore: 3 });
  });

  it("carries the correct loserScore when p2 wins at deuce", () => {
    expect(getWinnerAndLoser(12, 14)).toEqual({ winner: 2, loserScore: 12 });
  });
});

describe("computeScoresFromLoser", () => {
  describe("standard finish (loserScore < 10 → winner gets 11)", () => {
    it("winner=1 with loser score 0", () => {
      expect(computeScoresFromLoser(1, 0)).toEqual([11, 0]);
    });

    it("winner=1 with loser score 9", () => {
      expect(computeScoresFromLoser(1, 9)).toEqual([11, 9]);
    });

    it("winner=2 with loser score 7", () => {
      expect(computeScoresFromLoser(2, 7)).toEqual([7, 11]);
    });

    it("winner=2 with loser score 0", () => {
      expect(computeScoresFromLoser(2, 0)).toEqual([0, 11]);
    });
  });

  describe("deuce finish (loserScore >= 10 → winner gets loserScore + 2)", () => {
    it("winner=1 at loser score 10 → 12-10", () => {
      expect(computeScoresFromLoser(1, 10)).toEqual([12, 10]);
    });

    it("winner=1 at loser score 13 → 15-13", () => {
      expect(computeScoresFromLoser(1, 13)).toEqual([15, 13]);
    });

    it("winner=2 at loser score 10 → 10-12", () => {
      expect(computeScoresFromLoser(2, 10)).toEqual([10, 12]);
    });

    it("winner=2 at loser score 15 → 15-17", () => {
      expect(computeScoresFromLoser(2, 15)).toEqual([15, 17]);
    });
  });

  describe("round-trip with getWinnerAndLoser", () => {
    it("reconstructed scores have the same winner and loser score", () => {
      const original = { winner: 1 as const, loserScore: 8 };
      const [p1, p2] = computeScoresFromLoser(original.winner, original.loserScore);
      const roundTripped = getWinnerAndLoser(p1, p2);
      expect(roundTripped).toEqual(original);
    });

    it("reconstructed deuce scores have the same winner and loser score", () => {
      const original = { winner: 2 as const, loserScore: 11 };
      const [p1, p2] = computeScoresFromLoser(original.winner, original.loserScore);
      const roundTripped = getWinnerAndLoser(p1, p2);
      expect(roundTripped).toEqual(original);
    });
  });
});
