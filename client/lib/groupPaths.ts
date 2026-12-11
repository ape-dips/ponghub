import { API_BASE_URL } from "@/lib/config";

// League pages per group (#266). /group/<slug>/... is that group's league; the
// old URLs (/, /players, ...) are the legacy league, exactly as before groups.
// The URL is the one source of the current group, so the site header and tab
// bar (outside the group's layout) and the pages agree on it.

/** The legacy group's slug: /group/office/... is the same league as the old URLs. Permanent, since links use it. */
export const LEGACY_SLUG = "office";

const GROUP_PATH = /^\/group\/([^/?#]+)(\/[^?#]*)?$/;

/** The group in `pathname` (null on the old URLs) and the page path inside it. */
export function splitGroupPath(pathname: string | null): { slug: string | null; path: string } {
  if (!pathname) return { slug: null, path: "/" };
  const match = GROUP_PATH.exec(pathname);
  if (!match) return { slug: null, path: pathname };
  const rest = match[2] && match[2] !== "/" ? match[2] : "/";
  return { slug: decodeURIComponent(match[1]), path: rest };
}

/** `href` (a league page path, e.g. "/matchup?a=1") inside group `slug`; unchanged for the legacy league (null). */
export function groupHref(slug: string | null, href: string): string {
  if (slug === null) return href;
  const base = `/group/${encodeURIComponent(slug)}`;
  if (href === "/") return base;
  if (href.startsWith("/?")) return `${base}${href.slice(1)}`;
  return `${base}${href}`;
}

/** Where the league API of group `slug` lives: /backend for the legacy league (null), else /backend/group/<slug>. */
export function groupApiBase(slug: string | null): string {
  return slug === null ? API_BASE_URL : `${API_BASE_URL}/group/${encodeURIComponent(slug)}`;
}

/** League pages without a dynamic part: every group has them. */
const GROUP_PAGES = ["/", "/history", "/match", "/matchup", "/players", "/players/compare", "/players/insights", "/stats", "/tournament"];

/**
 * Where switching to group `slug` goes from league page `path` (#267): the same
 * page where every group has it, else its section (a tournament → Tournaments),
 * else the Leaderboard. Queries are dropped: player and tournament ids are per group.
 */
export function switchGroupHref(path: string, slug: string): string {
  const page =
    GROUP_PAGES.find((p) => p === path) ??
    GROUP_PAGES.filter((p) => p !== "/" && path.startsWith(`${p}/`)).sort((a, b) => b.length - a.length)[0] ??
    "/";
  return groupHref(slug, page);
}
