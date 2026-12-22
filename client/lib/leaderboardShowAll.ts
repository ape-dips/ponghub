// "Show all" on the phone Leaderboard is remembered per device in a cookie, so the
// server renders the table open or closed and the page doesn't jump (like the theme).

export const SHOW_ALL_COOKIE = "leaderboardShowAll";

const YEAR_SECONDS = 31_536_000;

/** The saved choice from the cookie's value: open only when it says "true". */
export function readShowAll(cookieValue: string | undefined): boolean {
  return cookieValue === "true";
}

/** The `document.cookie` string that saves the choice for the whole site. */
export function showAllCookie(expanded: boolean): string {
  return `${SHOW_ALL_COOKIE}=${expanded}; path=/; max-age=${YEAR_SECONDS}; samesite=lax`;
}
