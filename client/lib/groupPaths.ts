import { API_BASE_URL } from "@/lib/config";

// League pages per group (#266). /group/<slug>/... is that group's league; the
// old URLs (/, /players, ...) are the legacy league, exactly as before groups.
// The URL is the one source of the current group, so the site header and tab
// bar (outside the group's layout) and the pages agree on it.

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
