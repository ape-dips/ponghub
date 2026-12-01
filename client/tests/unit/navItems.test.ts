import { describe, expect, it } from "vitest";
import { history, isActive, isMoreActive, leaderboard, moreItems, record, tournaments } from "@/components/shell/navItems";

const [players, insights, compare, hallOfFame] = moreItems;

describe("isActive", () => {
  it.each([
    [leaderboard, "/", true],
    [leaderboard, "/history", false],
    [history, "/history", true],
    [record, "/match", true],
    [record, "/match/report", true],
    [record, "/matchup", false],
    [tournaments, "/tournament", true],
    [tournaments, "/tournament/abc123", true],
    [players, "/players", true],
    [players, "/players/insights", false],
    [players, "/players/compare", false],
    [insights, "/players/insights", true],
    [insights, "/matchup", true],
    [compare, "/players/compare", true],
    [hallOfFame, "/stats", true],
  ])("%s on %s is %s", (item, pathname, expected) => {
    expect(isActive(item, pathname)).toBe(expected);
  });
});

describe("isMoreActive", () => {
  it.each([
    ["/players", true],
    ["/players/compare", true],
    ["/matchup", true],
    ["/stats", true],
    ["/", false],
    ["/history", false],
    ["/match", false],
    ["/tournament/x", false],
  ])("%s → %s", (pathname, expected) => {
    expect(isMoreActive(pathname)).toBe(expected);
  });
});
