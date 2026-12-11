import { describe, expect, it } from "vitest";
import { groupApiBase, groupHref, splitGroupPath } from "@/lib/groupPaths";

// League pages per group (#266): /group/<slug>/... is the group's league, the
// old URLs are the legacy league. Links and fetches take the group from the URL.

describe("splitGroupPath", () => {
  it("finds the slug and the page path inside a group", () => {
    expect(splitGroupPath("/group/office/players")).toEqual({ slug: "office", path: "/players" });
    expect(splitGroupPath("/group/scranton/tournament/7/display")).toEqual({ slug: "scranton", path: "/tournament/7/display" });
  });

  it("treats the group's root as its leaderboard", () => {
    expect(splitGroupPath("/group/scranton")).toEqual({ slug: "scranton", path: "/" });
    expect(splitGroupPath("/group/scranton/")).toEqual({ slug: "scranton", path: "/" });
  });

  it("leaves the old URLs to the legacy league", () => {
    expect(splitGroupPath("/players/insights")).toEqual({ slug: null, path: "/players/insights" });
    expect(splitGroupPath("/")).toEqual({ slug: null, path: "/" });
    expect(splitGroupPath("/groups")).toEqual({ slug: null, path: "/groups" });
    expect(splitGroupPath("/group")).toEqual({ slug: null, path: "/group" });
  });

  it("reads no pathname (outside the app router) as the legacy league", () => {
    expect(splitGroupPath(null)).toEqual({ slug: null, path: "/" });
  });
});

describe("groupHref", () => {
  it("keeps links unchanged outside a group", () => {
    expect(groupHref(null, "/")).toBe("/");
    expect(groupHref(null, "/matchup?a=1&b=2")).toBe("/matchup?a=1&b=2");
  });

  it("keeps links inside the group", () => {
    expect(groupHref("scranton", "/")).toBe("/group/scranton");
    expect(groupHref("scranton", "/?hideInactive=true")).toBe("/group/scranton?hideInactive=true");
    expect(groupHref("scranton", "/matchup?a=1&b=2")).toBe("/group/scranton/matchup?a=1&b=2");
    expect(groupHref("office", "/tournament/3")).toBe("/group/office/tournament/3");
  });
});

describe("groupApiBase", () => {
  it("is /backend for the legacy league and the group's routes inside a group", () => {
    expect(groupApiBase(null)).toBe("/backend");
    expect(groupApiBase("scranton")).toBe("/backend/group/scranton");
  });
});
