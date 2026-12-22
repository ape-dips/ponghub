import { describe, expect, it } from "vitest";
import { matchupSelection } from "@/lib/matchupSelection";
import { makePlayer } from "../fixtures/builders";

const ada = makePlayer({ id: 1, name: "Ada" });
const ben = makePlayer({ id: 2, name: "Ben" });
const players = [ada, ben];

describe("matchupSelection", () => {
  it("is ready with both players when two different known ids are given", () => {
    expect(matchupSelection(1, 2, players)).toEqual({ status: "ready", playerA: ada, playerB: ben, pickedA: 1, pickedB: 2 });
  });

  it("asks for two players while one or both are missing, keeping the one picked", () => {
    expect(matchupSelection(null, null, players)).toEqual({
      status: "incomplete",
      message: "Pick two players to see their head-to-head.",
      pickedA: "",
      pickedB: "",
    });
    expect(matchupSelection(1, null, players)).toMatchObject({ status: "incomplete", pickedA: 1, pickedB: "" });
  });

  it("asks for two different players when both ids are the same", () => {
    expect(matchupSelection(1, 1, players)).toEqual({
      status: "same",
      message: "Pick two different players.",
      pickedA: 1,
      pickedB: 1,
    });
  });

  it("names the id that has no player, and leaves that side unpicked", () => {
    expect(matchupSelection(1, 999, players)).toEqual({
      status: "unknown",
      message: "No player with id 999. Pick another player.",
      pickedA: 1,
      pickedB: "",
    });
    expect(matchupSelection(998, null, players)).toMatchObject({ status: "unknown", message: "No player with id 998. Pick two players." });
  });

  it("names both ids when neither has a player", () => {
    expect(matchupSelection(998, 999, players)).toMatchObject({
      status: "unknown",
      message: "No players with ids 998 and 999. Pick two players.",
    });
  });
});
