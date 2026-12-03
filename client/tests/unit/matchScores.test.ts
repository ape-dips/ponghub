import { describe, expect, it } from "vitest";
import { computeScoresFromLoser, getWinnerAndLoser, stepScore, typeDigit } from "@/lib/matchScores";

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

describe("stepScore", () => {
  describe("ArrowLeft — widen gap (loserScore--)", () => {
    it("P1 wins: 11-7 → 11-6", () => {
      expect(stepScore("ArrowLeft", 11, 7)).toEqual([11, 6]);
    });

    it("P1 wins: 11-9 → 11-8 (at minimum non-deuce margin)", () => {
      expect(stepScore("ArrowLeft", 11, 9)).toEqual([11, 8]);
    });

    it("P1 wins: 12-10 → 11-9 (steps back out of deuce)", () => {
      expect(stepScore("ArrowLeft", 12, 10)).toEqual([11, 9]);
    });

    it("P2 wins: 7-11 → 6-11", () => {
      expect(stepScore("ArrowLeft", 7, 11)).toEqual([6, 11]);
    });

    it("P1 wins 11-0: no-op at floor", () => {
      expect(stepScore("ArrowLeft", 11, 0)).toEqual([11, 0]);
    });

    it("P2 wins 0-11: no-op at floor", () => {
      expect(stepScore("ArrowLeft", 0, 11)).toEqual([0, 11]);
    });
  });

  describe("ArrowRight — close gap / enter deuce (loserScore++)", () => {
    it("P1 wins: 11-7 → 11-8", () => {
      expect(stepScore("ArrowRight", 11, 7)).toEqual([11, 8]);
    });

    it("P1 wins: 11-9 → 12-10 (enters deuce)", () => {
      expect(stepScore("ArrowRight", 11, 9)).toEqual([12, 10]);
    });

    it("P1 wins: 12-10 → 13-11 (deuce progression)", () => {
      expect(stepScore("ArrowRight", 12, 10)).toEqual([13, 11]);
    });

    it("P2 wins: 8-11 → 9-11", () => {
      expect(stepScore("ArrowRight", 8, 11)).toEqual([9, 11]);
    });

    it("P2 wins: 9-11 → 10-12 (enters deuce)", () => {
      expect(stepScore("ArrowRight", 9, 11)).toEqual([10, 12]);
    });
  });

  describe("Space — swap winner, keep loserScore", () => {
    it("P1 wins: 11-9 → 9-11", () => {
      expect(stepScore(" ", 11, 9)).toEqual([9, 11]);
    });

    it("P2 wins: 7-11 → 11-7", () => {
      expect(stepScore(" ", 7, 11)).toEqual([11, 7]);
    });

    it("deuce P1 wins: 12-10 → 10-12", () => {
      expect(stepScore(" ", 12, 10)).toEqual([10, 12]);
    });
  });

  describe("tied scores — no-op", () => {
    it("returns scores unchanged when tied (no valid winner)", () => {
      expect(stepScore("ArrowLeft", 10, 10)).toEqual([10, 10]);
    });
  });
});

describe("typeDigit: a digit typed into a score box", () => {
  it("replaces a selected score: 9, selected, then 7 gives 7, not 97", () => {
    expect(typeDigit(9, 7, true)).toBe(7);
    expect(typeDigit(11, 4, true)).toBe(4);
  });

  it("adds to a one-digit score that isn't selected", () => {
    expect(typeDigit(1, 3, false)).toBe(13);
    expect(typeDigit(0, 5, false)).toBe(5);
  });

  it("starts over on a two-digit score", () => {
    expect(typeDigit(11, 8, false)).toBe(8);
  });

  it("never goes above 99", () => {
    expect(typeDigit(9, 9, false)).toBe(99);
  });
});
