import { LEGACY_LEAGUE_ID, leagueHref, splitLeaguePath } from "@/lib/leaguePaths";

// Where the nav's league pages go (#339). Inside a league the URL says, and on
// the old URLs it's the legacy league. `/` (every league, #333) and your own
// settings belong to no league, so there the nav follows the user's leagues.

/** A league the user is in: the parts of a membership the nav needs. */
export type NavMembership = { leagueId: string; name: string };

export type NavLeague =
  /** The page's own league from the URL; null is the legacy league's old URLs. */
  | { kind: "page"; leagueId: string | null }
  /** On a page of no league: one of the user's leagues, named in the links. */
  | { kind: "yours"; leagueId: string; name: string }
  /** On `/`, signed in and in no league: Record match points at the invite code field. */
  | { kind: "join" };

/** Your own settings (#325): they belong to no league. */
export const isAccountPage = (pathname: string) => pathname === "/settings" || pathname.startsWith("/settings/");

/** The league a page belongs to, for remembering where the user was: null on `/` and your settings. */
export function leagueOfPage(pathname: string): string | null {
  const { leagueId, path } = splitLeaguePath(pathname);
  if (leagueId !== null) return leagueId;
  return path === "/" || isAccountPage(path) ? null : LEGACY_LEAGUE_ID;
}

/**
 * Where the nav goes from `pathname`. `memberships` is null when nobody is
 * signed in or the accounts toggle is off: then nothing changes. On a page of
 * no league, the user's league they were last in (`lastLeague`), else their
 * first. In no league, `/` asks them to join first.
 */
export function navLeague(pathname: string, memberships: readonly NavMembership[] | null, lastLeague: string | null): NavLeague {
  const { leagueId, path } = splitLeaguePath(pathname);
  if (leagueId !== null || memberships === null || leagueOfPage(pathname) !== null) return { kind: "page", leagueId };
  if (memberships.length === 0) return path === "/" ? { kind: "join" } : { kind: "page", leagueId: null };
  const league = memberships.find((m) => m.leagueId === lastLeague) ?? memberships[0];
  return { kind: "yours", leagueId: league.leagueId, name: league.name };
}

/** `href` (a league page path) where the nav goes. Following your league, the Leaderboard stays All leagues. */
export function navHref(target: NavLeague, href: string): string {
  if (target.kind === "join") return href;
  if (target.kind === "yours" && href === "/") return href;
  return leagueHref(target.leagueId, href);
}
