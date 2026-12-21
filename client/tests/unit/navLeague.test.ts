import { describe, expect, it } from "vitest";
import { leagueOfPage, navHref, navLeague } from "@/lib/navLeague";

// Where the nav's league pages go (#339). On a page of no league (`/`, the
// combined Leaderboard, and your own settings) the URL can't say, so the nav
// follows the user's leagues instead of leaving them at the legacy league's URLs.

const oslo = { leagueId: "oslo1", name: "Oslo" };
const bergen = { leagueId: "bergen2", name: "Bergen" };

describe("navLeague", () => {
  it("inside a league, the nav stays in it whoever is signed in", () => {
    expect(navLeague("/league/oslo1/history", [bergen], null)).toEqual({ kind: "page", leagueId: "oslo1" });
    expect(navLeague("/league/legacy", null, null)).toEqual({ kind: "page", leagueId: "legacy" });
  });

  it("on the legacy league's old URLs, the nav stays there", () => {
    expect(navLeague("/history", [oslo], "oslo1")).toEqual({ kind: "page", leagueId: null });
    expect(navLeague("/players/insights", [], null)).toEqual({ kind: "page", leagueId: null });
  });

  it("signed out or with the toggle off, / keeps the legacy league's URLs", () => {
    expect(navLeague("/", null, null)).toEqual({ kind: "page", leagueId: null });
    expect(navLeague("/", null, "oslo1")).toEqual({ kind: "page", leagueId: null });
  });

  it("on / with one league, the nav goes to it", () => {
    expect(navLeague("/", [oslo], null)).toEqual({ kind: "yours", leagueId: "oslo1", name: "Oslo" });
  });

  it("on / with several leagues, the nav goes to the last one they were in", () => {
    expect(navLeague("/", [oslo, bergen], "bergen2")).toEqual({ kind: "yours", leagueId: "bergen2", name: "Bergen" });
  });

  it("with several leagues and none remembered, or one they left, it goes to their first", () => {
    expect(navLeague("/", [oslo, bergen], null)).toEqual({ kind: "yours", leagueId: "oslo1", name: "Oslo" });
    expect(navLeague("/", [oslo, bergen], "gone")).toEqual({ kind: "yours", leagueId: "oslo1", name: "Oslo" });
  });

  it("your own settings belong to no league, so they follow your league too", () => {
    expect(navLeague("/settings", [oslo], null)).toEqual({ kind: "yours", leagueId: "oslo1", name: "Oslo" });
    expect(navLeague("/settings/leagues", [oslo, bergen], "bergen2")).toEqual({ kind: "yours", leagueId: "bergen2", name: "Bergen" });
  });

  it("on / in no league, Record match asks them to join first", () => {
    expect(navLeague("/", [], null)).toEqual({ kind: "join" });
  });

  it("in no league on their settings, the nav keeps the legacy league's URLs", () => {
    expect(navLeague("/settings", [], null)).toEqual({ kind: "page", leagueId: null });
  });
});

describe("navHref", () => {
  it("puts the league's pages in the league the nav goes to", () => {
    expect(navHref({ kind: "yours", leagueId: "oslo1", name: "Oslo" }, "/history")).toBe("/league/oslo1/history");
    expect(navHref({ kind: "page", leagueId: "oslo1" }, "/match")).toBe("/league/oslo1/match");
    expect(navHref({ kind: "page", leagueId: null }, "/history")).toBe("/history");
  });

  it("keeps the Leaderboard on All leagues when the nav follows your league", () => {
    expect(navHref({ kind: "yours", leagueId: "oslo1", name: "Oslo" }, "/")).toBe("/");
    expect(navHref({ kind: "page", leagueId: "oslo1" }, "/")).toBe("/league/oslo1");
  });

  it("in no league, the pages to look at stay at the legacy league's URLs", () => {
    expect(navHref({ kind: "join" }, "/history")).toBe("/history");
  });
});

describe("leagueOfPage", () => {
  it("is the league in the URL, the legacy league on the old URLs, and none on / or settings", () => {
    expect(leagueOfPage("/league/oslo1/tournament/3")).toBe("oslo1");
    expect(leagueOfPage("/history")).toBe("legacy");
    expect(leagueOfPage("/")).toBeNull();
    expect(leagueOfPage("/settings/leagues")).toBeNull();
  });
});
