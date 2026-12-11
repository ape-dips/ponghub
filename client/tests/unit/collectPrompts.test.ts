import { describe, expect, it } from "vitest";
import { validateScores } from "@/features/matches/domain/matchRules";
import { expectedText, makePrompts } from "@/lib/voice/collectPrompts";

const names = ["Aksel", "Ida", "Marius", "Morten M", "Morten K", "Siri"];

/** A seeded generator, so a failure can be replayed. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

describe("makePrompts", () => {
  const prompts = Array.from({ length: 50 }, (_, seed) => makePrompts(names, 10, seeded(seed + 1))).flat();
  const matches = prompts.flatMap((prompt) => prompt.matches);

  it("makes as many prompts as asked for", () => {
    expect(makePrompts(names, 10, seeded(7))).toHaveLength(10);
  });

  it("only proposes scores a match can end on, between two different players on the roster", () => {
    for (const match of matches) {
      expect(validateScores(match.winnerScore, match.loserScore)).toBeNull();
      expect(names).toContain(match.winner);
      expect(names).toContain(match.loser);
      expect(match.winner).not.toBe(match.loser);
    }
  });

  it("covers the hard cases: shutouts, deuce scores and several matches in one go", () => {
    expect(matches.some((match) => match.loserScore === 0)).toBe(true);
    expect(matches.some((match) => match.winnerScore > 11)).toBe(true);
    expect(prompts.some((prompt) => prompt.matches.length > 1)).toBe(true);
    expect(prompts.every((prompt) => prompt.matches.length <= 3)).toBe(true);
  });

  it("gives the same prompts for the same random numbers", () => {
    expect(makePrompts(names, 10, seeded(3))).toEqual(makePrompts(names, 10, seeded(3)));
  });

  it("makes nothing without two players", () => {
    expect(makePrompts(["Aksel"], 10, seeded(1))).toEqual([]);
  });
});

describe("expectedText", () => {
  it("writes the matches the way pnpm voice:eval reads them", () => {
    expect(
      expectedText([
        { winner: "Aksel", loser: "Marius", winnerScore: 11, loserScore: 4 },
        { winner: "Marius", loser: "Aksel", winnerScore: 12, loserScore: 10 },
      ]),
    ).toBe("Aksel 11-4 Marius; Marius 12-10 Aksel");
  });
});
