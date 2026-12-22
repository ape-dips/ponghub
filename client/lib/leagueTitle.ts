/**
 * A page's `<title>`. On a league's own pages (#425, #454) the league's name goes in front of the page's, as
 * "All leagues Leaderboard" does (#415); at the old URLs (no league name) it's "<Page> | PongHub" as always.
 */
export const leaguePageTitle = (page: string, leagueName?: string | null) =>
  leagueName ? `${leagueName} ${page} | PongHub` : `${page} | PongHub`;
