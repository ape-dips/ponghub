import { API_BASE_URL } from "@/lib/config";

// League pages per league (#266, #323). /league/<id>/... is that league; the
// old URLs (/, /players, ...) are the legacy league, exactly as before leagues.
// The URL is the one source of the current league, so the site header and tab
// bar (outside the league's layout) and the pages agree on it.

/** The legacy league's id: /league/legacy/... is the same league as the old URLs. */
export const LEGACY_LEAGUE_ID = "legacy";

const LEAGUE_PATH = /^\/league\/([^/?#]+)(\/[^?#]*)?$/;

/** The league id in `pathname` (null on the old URLs) and the page path inside it. */
export function splitLeaguePath(pathname: string | null): { leagueId: string | null; path: string } {
  if (!pathname) return { leagueId: null, path: "/" };
  const match = LEAGUE_PATH.exec(pathname);
  if (!match) return { leagueId: null, path: pathname };
  const rest = match[2] && match[2] !== "/" ? match[2] : "/";
  return { leagueId: decodeURIComponent(match[1]), path: rest };
}

/** `href` (a league page path, e.g. "/matchup?a=1") inside league `leagueId`; unchanged for the old URLs (null). */
export function leagueHref(leagueId: string | null, href: string): string {
  if (leagueId === null) return href;
  const base = `/league/${encodeURIComponent(leagueId)}`;
  if (href === "/") return base;
  if (href.startsWith("/?")) return `${base}${href.slice(1)}`;
  return `${base}${href}`;
}

/** Where the API of league `leagueId` lives: /backend on the old URLs (null), else /backend/league/<id>. */
export function leagueApiBase(leagueId: string | null): string {
  return leagueId === null ? API_BASE_URL : `${API_BASE_URL}/league/${encodeURIComponent(leagueId)}`;
}

/** League pages without a dynamic part: every league has them. */
const LEAGUE_PAGES = ["/", "/history", "/match", "/match/voice", "/matchup", "/players", "/players/compare", "/players/insights", "/stats", "/tournament"];

/** A league's settings sections (#326), under /league/<id>/settings. */
export const LEAGUE_SETTINGS_PAGES = ["/settings", "/settings/general", "/settings/members", "/settings/invite"];

/**
 * Where switching to league `leagueId` goes from `pathname` (#267, #326): the
 * same page where every league has it, else its section (a tournament →
 * Tournaments), else the Leaderboard. From a league's settings, the same
 * section in the other league when `canManage` it, else its Leaderboard.
 * `leagueId` null leaves the leagues for the old URLs (/, /players, ...).
 * Queries are dropped: player and tournament ids are per league.
 */
export function switchLeagueHref(pathname: string, leagueId: string | null, canManage = false): string {
  const { leagueId: from, path } = splitLeaguePath(pathname);
  if (from !== null && LEAGUE_SETTINGS_PAGES.includes(path)) {
    return leagueHref(leagueId, leagueId !== null && canManage ? path : "/");
  }
  const page =
    LEAGUE_PAGES.find((p) => p === path) ??
    LEAGUE_PAGES.filter((p) => p !== "/" && path.startsWith(`${p}/`)).sort((a, b) => b.length - a.length)[0] ??
    "/";
  return leagueHref(leagueId, page);
}

// A tournament's pages: /tournament/<id> and its TV display.
const TOURNAMENT_PAGE = /^\/tournament\/[^/]+(\/display)?$/;

/**
 * The page path inside the legacy league for one of its URLs, or null for any
 * other URL (#414): the old URLs of the pages every league has (not `/`, the
 * combined Leaderboard with accounts on) and anything under /league/legacy.
 */
export function legacyLeaguePath(pathname: string): string | null {
  const { leagueId, path } = splitLeaguePath(pathname);
  if (leagueId === LEGACY_LEAGUE_ID) return path;
  if (leagueId !== null || path === "/") return null;
  return LEAGUE_PAGES.includes(path) || TOURNAMENT_PAGE.test(path) ? path : null;
}
