import { describe, expect, it } from "vitest";
import { choosePlayer, needsChoice, proposalFrom } from "@/lib/voice/playerChoices";

// Aksel 1, Ida 2, Morten M 3, Morten K 4.
const MORTENS = [3, 4];

describe("proposalFrom", () => {
  it("is a plain proposal when each side is one player", () => {
    expect(proposalFrom([1], [2], 11, 6)).toEqual({ winnerId: 1, loserId: 2, winnerScore: 11, loserScore: 6 });
  });

  it("leaves a side said by a shared first name to pick", () => {
    const proposal = proposalFrom(MORTENS, [1], 11, 6);
    expect(proposal).toEqual({ winnerId: 0, loserId: 1, winnerScore: 11, loserScore: 6, choices: { winner: MORTENS } });
    expect(needsChoice(proposal!)).toBe(true);
  });

  it("drops the other player from the choices: Morten M against Morten means Morten K", () => {
    expect(proposalFrom([3], MORTENS, 11, 6)).toEqual({ winnerId: 3, loserId: 4, winnerScore: 11, loserScore: 6 });
  });

  it("is nothing when it can only be someone against themselves", () => {
    expect(proposalFrom([1], [1], 11, 6)).toBeNull();
    expect(proposalFrom([], [1], 11, 6)).toBeNull();
  });
});

describe("choosePlayer", () => {
  it("fills in the side picked and stops asking", () => {
    const rows = [proposalFrom(MORTENS, [1], 11, 6)!];
    expect(choosePlayer(rows, 0, "winner", 4)).toEqual([{ winnerId: 4, loserId: 1, winnerScore: 11, loserScore: 6 }]);
  });

  it("gives the same name the same player in the other matches of the recording", () => {
    const rows = [proposalFrom(MORTENS, [1], 11, 6)!, proposalFrom([1], MORTENS, 11, 4)!, proposalFrom([2], [1], 11, 2)!];
    expect(choosePlayer(rows, 0, "winner", 3)).toEqual([
      { winnerId: 3, loserId: 1, winnerScore: 11, loserScore: 6 },
      { winnerId: 1, loserId: 3, winnerScore: 11, loserScore: 4 },
      { winnerId: 2, loserId: 1, winnerScore: 11, loserScore: 2 },
    ]);
  });

  it("fills in the other Morten when both were just 'Morten'", () => {
    const rows = [proposalFrom(MORTENS, MORTENS, 11, 6)!];
    expect(rows[0].choices).toEqual({ winner: MORTENS, loser: MORTENS });
    expect(choosePlayer(rows, 0, "loser", 3)).toEqual([{ winnerId: 4, loserId: 3, winnerScore: 11, loserScore: 6 }]);
  });

  it("ignores a player who isn't one of the choices", () => {
    const rows = [proposalFrom(MORTENS, [1], 11, 6)!];
    expect(choosePlayer(rows, 0, "winner", 2)).toBe(rows);
  });
});
