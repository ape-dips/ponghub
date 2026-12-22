import { describe, expect, it } from "vitest";
import { leaguePageTitle } from "@/lib/leagueTitle";

// A league page's <title> (#425): the league's name in front of the page, like "All leagues Leaderboard".
describe("leaguePageTitle", () => {
  it("puts the league's name before the page's", () => {
    expect(leaguePageTitle("Leaderboard", "Tromsø")).toBe("Tromsø Leaderboard | PongHub");
    expect(leaguePageTitle("Match History", "Office league")).toBe("Office league Match History | PongHub");
  });
});

describe("leaguePageTitle without a league", () => {
  it("is the plain title at the old URLs", () => {
    expect(leaguePageTitle("Hall of Fame", null)).toBe("Hall of Fame | PongHub");
    expect(leaguePageTitle("Hall of Fame")).toBe("Hall of Fame | PongHub");
  });
});
