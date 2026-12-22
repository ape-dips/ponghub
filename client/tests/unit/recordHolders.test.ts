import { describe, expect, it } from "vitest";
import { holderFactory } from "@/lib/recordHolders";

const players = [
  { id: 1 },
  { id: 2, hidden: true as const },
];

describe("Hall of Fame record holders", () => {
  it("link to the player's Insights on the old URLs", () => {
    expect(holderFactory(players, null)(1, "Ada")).toEqual({ name: "Ada", href: "/players/insights?player=1" });
  });

  it("link to Insights inside the league being shown", () => {
    expect(holderFactory(players, "k7f2")(1, "Ada")).toEqual({ name: "Ada", href: "/league/k7f2/players/insights?player=1" });
  });

  it("show a player who left the league without a link", () => {
    expect(holderFactory(players, "k7f2")(2, "Bo")).toEqual({ name: "Bo", href: null });
  });
});
