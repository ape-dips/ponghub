import type { LucideIcon } from "lucide-react";
import { ChartLine, Crown, GitCompareArrows, History, Mic, Plus, Swords, Trophy, Users } from "lucide-react";

export type NavItem = {
  /** Visible label. Short enough for a 64px tab. */
  label: string;
  /** Accessible name when it says more than the label (it must start with the label, WCAG 2.5.3). */
  name?: string;
  href: string;
  icon: LucideIcon;
  /** Extra path prefixes that count as this page. */
  also?: string[];
  /** Only in the legacy league: its API has no league-scoped twin yet (#301). */
  legacyOnly?: boolean;
};

/** The tabs (phone and tablet) and top-nav links (desktop), in order. Record is the primary action. */
export const leaderboard: NavItem = { label: "Leaderboard", href: "/", icon: Trophy };
export const history: NavItem = { label: "History", href: "/history", icon: History };
export const record: NavItem = { label: "Record", name: "Record match", href: "/match", icon: Plus };
export const tournaments: NavItem = { label: "Tournaments", href: "/tournament", icon: Swords };

/** Behind More: the sheet on phones, the menu on desktop. */
export const moreItems: NavItem[] = [
  { label: "Players", href: "/players", icon: Users },
  { label: "Insights", href: "/players/insights", icon: ChartLine, also: ["/matchup"] },
  { label: "Compare", href: "/players/compare", icon: GitCompareArrows },
  { label: "Hall of Fame", href: "/stats", icon: Crown },
  // Full screen, made for the wall tablet by the table.
  { label: "Record by Voice", href: "/match/voice", icon: Mic, legacyOnly: true },
];

/** The More items on a page of league `leagueId` (null: the legacy league's old URLs, which have them all). */
export const moreItemsFor = (leagueId: string | null) =>
  leagueId === null ? moreItems : moreItems.filter((item) => !item.legacyOnly);

/** Whether `pathname` is on `item`'s page or below it. "/" only matches itself. */
export function isActive(item: NavItem, pathname: string): boolean {
  const matches = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
  if (item.href === "/players") return pathname === "/players" || pathname.startsWith("/players/stats");
  return matches(item.href) || (item.also ?? []).some(matches);
}

export const isMoreActive = (pathname: string) => moreItems.some((item) => isActive(item, pathname));
