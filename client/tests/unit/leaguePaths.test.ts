import { describe, expect, it } from "vitest";
import { leagueApiBase, leagueHref, splitLeaguePath, switchLeagueHref } from "@/lib/leaguePaths";

// League pages per league (#266, #323): /league/<id>/... is that league, the
// old URLs are the legacy league. Links and fetches take the league from the URL.

describe("splitLeaguePath", () => {
  it("finds the league id and the page path inside a league", () => {
    expect(splitLeaguePath("/league/legacy/players")).toEqual({ leagueId: "legacy", path: "/players" });
    expect(splitLeaguePath("/league/k7f2x9/tournament/7/display")).toEqual({ leagueId: "k7f2x9", path: "/tournament/7/display" });
  });

  it("treats the league's root as its Leaderboard", () => {
    expect(splitLeaguePath("/league/k7f2x9")).toEqual({ leagueId: "k7f2x9", path: "/" });
    expect(splitLeaguePath("/league/k7f2x9/")).toEqual({ leagueId: "k7f2x9", path: "/" });
  });

  it("leaves the old URLs to the legacy league", () => {
    expect(splitLeaguePath("/players/insights")).toEqual({ leagueId: null, path: "/players/insights" });
    expect(splitLeaguePath("/")).toEqual({ leagueId: null, path: "/" });
    expect(splitLeaguePath("/leagues")).toEqual({ leagueId: null, path: "/leagues" });
    expect(splitLeaguePath("/league")).toEqual({ leagueId: null, path: "/league" });
  });

  it("no longer reads the old /group/<slug> URLs as a league", () => {
    expect(splitLeaguePath("/group/office/players")).toEqual({ leagueId: null, path: "/group/office/players" });
  });

  it("reads no pathname (outside the app router) as the legacy league", () => {
    expect(splitLeaguePath(null)).toEqual({ leagueId: null, path: "/" });
  });
});

describe("leagueHref", () => {
  it("keeps links unchanged on the old URLs", () => {
    expect(leagueHref(null, "/")).toBe("/");
    expect(leagueHref(null, "/matchup?a=1&b=2")).toBe("/matchup?a=1&b=2");
  });

  it("keeps links inside the league", () => {
    expect(leagueHref("k7f2x9", "/")).toBe("/league/k7f2x9");
    expect(leagueHref("k7f2x9", "/?hideInactive=true")).toBe("/league/k7f2x9?hideInactive=true");
    expect(leagueHref("k7f2x9", "/matchup?a=1&b=2")).toBe("/league/k7f2x9/matchup?a=1&b=2");
    expect(leagueHref("legacy", "/tournament/3")).toBe("/league/legacy/tournament/3");
  });
});

describe("leagueApiBase", () => {
  it("is /backend on the old URLs and the league's routes inside a league", () => {
    expect(leagueApiBase(null)).toBe("/backend");
    expect(leagueApiBase("k7f2x9")).toBe("/backend/league/k7f2x9");
  });
});

describe("switchLeagueHref", () => {
  it("keeps the page when every league has it", () => {
    expect(switchLeagueHref("/history", "k7f2x9")).toBe("/league/k7f2x9/history");
    expect(switchLeagueHref("/players/insights", "k7f2x9")).toBe("/league/k7f2x9/players/insights");
    expect(switchLeagueHref("/", "legacy")).toBe("/league/legacy");
  });

  it("goes to the section's page when the current page is one league's own (a tournament, a player)", () => {
    expect(switchLeagueHref("/tournament/7", "k7f2x9")).toBe("/league/k7f2x9/tournament");
    expect(switchLeagueHref("/tournament/7/display", "k7f2x9")).toBe("/league/k7f2x9/tournament");
    expect(switchLeagueHref("/players/stats", "k7f2x9")).toBe("/league/k7f2x9/players");
  });

  it("goes to the Leaderboard from a page leagues don't have", () => {
    expect(switchLeagueHref("/whats-new", "k7f2x9")).toBe("/league/k7f2x9");
    expect(switchLeagueHref("/standings", "k7f2x9")).toBe("/league/k7f2x9");
  });

  it("leaves voice recording, which only the legacy league has, for the match page", () => {
    expect(switchLeagueHref("/match/voice", "k7f2x9")).toBe("/league/k7f2x9/match");
  });

  it("takes the league out of the URL from inside a league", () => {
    expect(switchLeagueHref("/league/k7f2x9/history", "p8v3hn")).toBe("/league/p8v3hn/history");
    expect(switchLeagueHref("/league/k7f2x9/players/12", "legacy")).toBe("/league/legacy/players");
  });

  it("goes back to the old URLs for league null: the same page where it exists, else /", () => {
    expect(switchLeagueHref("/league/k7f2x9/players", null)).toBe("/players");
    expect(switchLeagueHref("/league/k7f2x9/tournament/3", null)).toBe("/tournament");
    expect(switchLeagueHref("/league/k7f2x9", null)).toBe("/");
    expect(switchLeagueHref("/league/k7f2x9/settings/members", null, true)).toBe("/");
  });

  it("keeps a league's settings section for a league you manage, else goes to its Leaderboard (#326)", () => {
    expect(switchLeagueHref("/league/k7f2x9/settings/members", "p8v3hn", true)).toBe("/league/p8v3hn/settings/members");
    expect(switchLeagueHref("/league/k7f2x9/settings", "legacy", true)).toBe("/league/legacy/settings");
    expect(switchLeagueHref("/league/k7f2x9/settings/invite", "p8v3hn", false)).toBe("/league/p8v3hn");
  });

  it("treats your own settings, outside any league, as a page leagues don't have", () => {
    expect(switchLeagueHref("/settings/members", "p8v3hn", true)).toBe("/league/p8v3hn");
    expect(switchLeagueHref("/settings/profile", "p8v3hn", true)).toBe("/league/p8v3hn");
  });
});
