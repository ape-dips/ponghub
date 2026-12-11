import { describe, expect, it } from "vitest";
import { bestOf, decideSeries, formatLabel, isFinal, requiredFormat } from "@/lib/tournamentSeries";
import { buildKnockout } from "@/lib/tournamentKnockout";
import { makeTournament } from "../fixtures/builders";

describe("decideSeries", () => {
  it("decides a best of one", () => {
    expect(decideSeries([[11, 5]], "bo1")).toEqual({ winner: "one", games: [[11, 5]] });
    expect(decideSeries([[9, 11]], "bo1")).toEqual({ winner: "two", games: [[9, 11]] });
  });

  it("stops at the game that decides the series and drops the rest", () => {
    expect(decideSeries([[11, 5], [11, 6], [11, 7]], "bo3")).toEqual({
      winner: "one",
      games: [[11, 5], [11, 6]],
    });
    expect(decideSeries([[11, 5], [5, 11], [8, 11], [11, 4], [3, 11]], "bo5")).toEqual({
      winner: "two",
      games: [[11, 5], [5, 11], [8, 11], [11, 4], [3, 11]],
    });
  });

  it.each([
    ["a tied game", [[11, 11]], "bo1", "Game 1 is tied."],
    ["a game not won by two", [[11, 5], [11, 10]], "bo3", "Game 2: Must win by two."],
    ["a game short of 11", [[9, 7]], "bo1", "Game 1: Winning score must reach 11."],
    ["an undecided series", [[11, 5], [5, 11]], "bo3", "The series isn't decided: a player needs 2 game wins."],
    ["no games", [], "bo1", "The series isn't decided: a player needs 1 game win."],
  ] as const)("rejects %s", (_label, games, format, error) => {
    expect(decideSeries(games.map((g) => [...g] as [number, number]), format)).toEqual({ error });
  });

  it("ignores invalid games after the series is decided", () => {
    expect(decideSeries([[11, 5], [3, 3]], "bo1")).toEqual({ winner: "one", games: [[11, 5]] });
  });
});

describe("series lengths", () => {
  it("reads the length from the format", () => {
    expect(["bo1", "bo3", "bo5", "bo7"].map((f) => bestOf(f as "bo1"))).toEqual([1, 3, 5, 7]);
    expect(formatLabel("bo7")).toBe("Best of 7");
  });

  it("finds the final in a bracket with byes", () => {
    // Five players: a bracket of 8, three rounds, the final in round 2.
    const t = makeTournament({ matches: buildKnockout([1, 2, 3, 4, 5]) });
    const finals = t.matches.filter((m) => isFinal(t, m));
    expect(finals.map((m) => m.round)).toEqual([2]);
  });

  it("gives each stage its length, and nothing when the tournament sets none", () => {
    const matches = buildKnockout([1, 2, 3, 4]);
    const group = { ...matches[0], id: "gAm0", stage: "group" as const, groupId: "A" };
    const t = makeTournament({ matches: [group, ...matches], formats: { group: "bo3", knockout: "bo5", final: "bo7" } });
    // Semifinals, the final, then third place at the knockout's length.
    expect([group, ...matches].map((m) => requiredFormat(t, m))).toEqual(["bo3", "bo5", "bo5", "bo7", "bo5"]);
    expect(requiredFormat({ ...t, formats: undefined }, group)).toBeUndefined();
  });

  it("decides a best of 7 at four game wins", () => {
    const four: [number, number][] = [[11, 5], [5, 11], [11, 5], [11, 5], [11, 5]];
    expect(decideSeries(four, "bo7")).toEqual({ winner: "one", games: four });
    expect(decideSeries(four.slice(0, 4), "bo7")).toEqual({ error: "The series isn't decided: a player needs 4 game wins." });
  });
});
