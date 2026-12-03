import { describe, expect, it } from "vitest";
import { decideSeries } from "@/lib/tournamentSeries";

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
