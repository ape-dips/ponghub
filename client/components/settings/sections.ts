import { Contrast, Lock, Shield, UserRound, UsersRound, type LucideIcon } from "lucide-react";
import { LEGACY_LEAGUE_ID, leagueHref } from "@/lib/leaguePaths";

// The settings pages' navigation model (#325): groups of sections, each its own
// URL. The frame (SettingsFrame) shows them as a side menu from `lg` and as a
// list you tap into below it. League settings (#326) build their own groups.

export type SettingsItem = { href: string; label: string; icon: LucideIcon };
/** A group of sections. `label` is null when there's only one group. */
export type SettingsGroup = { label: string | null; items: SettingsItem[] };

export const SETTINGS_HOME = "/settings";

const YOU: SettingsItem[] = [
  { href: "/settings/profile", label: "Profile", icon: UserRound },
  { href: "/settings/appearance", label: "Appearance", icon: Contrast },
  { href: "/settings/leagues", label: "Your leagues", icon: UsersRound },
  { href: "/settings/privacy", label: "Privacy", icon: Lock },
];

const SITE: SettingsItem[] = [
  { href: "/settings/site/leagues", label: "Leagues", icon: UsersRound },
  { href: "/settings/site/admins", label: "Site admins", icon: Shield },
];

/** Your settings: You, and for site admins also Site. Sections you have no role for aren't there at all. */
export function personalSettingsGroups(siteAdmin: boolean): SettingsGroup[] {
  return siteAdmin ? [{ label: "You", items: YOU }, { label: "Site", items: SITE }] : [{ label: null, items: YOU }];
}

/**
 * The section `pathname` shows. The frame's home (`/settings`) shows the list
 * below `lg` and the first section from `lg`, so the side menu marks that one.
 */
export function currentItem(groups: SettingsGroup[], home: string, pathname: string): SettingsItem | null {
  const items = groups.flatMap((g) => g.items);
  if (pathname === home || pathname === `${home}/`) return items[0] ?? null;
  return items.find((item) => item.href === pathname) ?? null;
}

/** A league's Leaderboard: the old URL (`/`) for the legacy league. */
export const leagueHome = (leagueId: string) => leagueHref(leagueId === LEGACY_LEAGUE_ID ? null : leagueId, "/");

/**
 * Whether `/league/<id>/settings` exists. It comes with #326; until then
 * nothing links to it, so no link on these pages ends on a 404.
 */
export const LEAGUE_SETTINGS_READY = false;

/** A league's settings page, or null while it doesn't exist yet. */
export const leagueSettingsHref = (leagueId: string): string | null =>
  LEAGUE_SETTINGS_READY ? `/league/${encodeURIComponent(leagueId)}/settings` : null;
