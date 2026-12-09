// Every page route, shared by visual regression, the layout checks, design
// shots and scripts/design-affected-routes.mjs. `page` is the file that renders
// it. Redirect-only routes (/standings, /players/stats) are left out.

/** @typedef {{ name: string; path: string; page: string }} Route */

/** @type {Route[]} */
export const routes = [
  { name: "standings", path: "/", page: "app/page.tsx" },
  { name: "players", path: "/players", page: "app/players/page.tsx" },
  { name: "insights", path: "/players/insights?player=3", page: "app/players/insights/page.tsx" },
  { name: "compare", path: "/players/compare", page: "app/players/compare/page.tsx" },
  { name: "matchup", path: "/matchup?a=2&b=3", page: "app/matchup/page.tsx" },
  { name: "match", path: "/match", page: "app/match/page.tsx" },
  { name: "match-report", path: "/match/report", page: "app/match/report/page.tsx" },
  { name: "history", path: "/history", page: "app/history/page.tsx" },
  { name: "stats", path: "/stats", page: "app/stats/page.tsx" },
  { name: "tournaments", path: "/tournament", page: "app/tournament/page.tsx" },
  { name: "whats-new", path: "/whats-new", page: "app/whats-new/page.tsx" },
];

/** The tournament detail page. Its id is random, so tournamentPath() looks it up. */
export const tournamentRoute = { name: "tournament", page: "app/tournament/[id]/page.tsx" };

/** The same page for a groups + knockout tournament: group tables instead of the bracket. */
export const tournamentGroupsRoute = { name: "tournament-groups", page: "app/tournament/[id]/page.tsx" };

/**
 * Path of the first tournament of a kind ("knockout" also matches old ones
 * without a kind), or null when there is none (the empty dataset).
 * @param {import("@playwright/test").APIRequestContext} request
 * @param {string} [baseURL]
 * @param {"knockout" | "groups"} [kind]
 */
export async function tournamentPath(request, baseURL = "", kind = "knockout") {
  const response = await request.get(`${baseURL}/backend/tournaments`);
  /** @type {{ id: string; kind?: string }[]} */
  const tournaments = await response.json();
  const found = tournaments.find((t) => (t.kind ?? "knockout") === kind);
  return found ? `/tournament/${found.id}` : null;
}
