import { describe, expect, it } from "vitest";
import { LEAGUE_SETTINGS_READY, SETTINGS_HOME, currentItem, leagueHome, leagueSettingsHref, personalSettingsGroups } from "@/components/settings/sections";

const shape = (siteAdmin: boolean) =>
  personalSettingsGroups(siteAdmin).map((g) => ({ label: g.label, items: g.items.map((i) => [i.label, i.href]) }));

describe("personal settings sections (#325)", () => {
  it("shows a user without a site role only their own sections, in one group without a label", () => {
    expect(shape(false)).toEqual([
      {
        label: null,
        items: [
          ["Profile", "/settings/profile"],
          ["Appearance", "/settings/appearance"],
          ["Your leagues", "/settings/leagues"],
          ["Privacy", "/settings/privacy"],
        ],
      },
    ]);
  });

  it("adds the Site group for site admins", () => {
    expect(shape(true).map((g) => g.label)).toEqual(["You", "Site"]);
    expect(shape(true)[1].items).toEqual([
      ["Leagues", "/settings/site/leagues"],
      ["Site admins", "/settings/site/admins"],
    ]);
  });

  it("marks the first section on the home URL, where the side menu shows it, and each section on its own URL", () => {
    const groups = personalSettingsGroups(true);
    expect(currentItem(groups, SETTINGS_HOME, "/settings")?.label).toBe("Profile");
    expect(currentItem(groups, SETTINGS_HOME, "/settings/site/admins")?.label).toBe("Site admins");
    expect(currentItem(personalSettingsGroups(false), SETTINGS_HOME, "/settings/site/admins")).toBeNull();
  });

  it("links a league to its Leaderboard, the old URL for the legacy league", () => {
    expect(leagueHome("legacy")).toBe("/");
    expect(leagueHome("k7f2")).toBe("/league/k7f2");
  });

  it("links to no league settings page until #326 adds it", () => {
    expect(leagueSettingsHref("k7f2")).toBe(LEAGUE_SETTINGS_READY ? "/league/k7f2/settings" : null);
  });
});
