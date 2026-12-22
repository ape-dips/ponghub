import type { AccountMembership } from "@/components/auth/accountApi";
import { leaderboardRowKey, type CombinedLeague, type LeaderboardRowData } from "./leaderboardRows";
import { phoneShownKeys, yourRowKeys } from "./leaderboardYou";

/** How many of a league's players All leagues shows before "Show all" (#426). */
export const LEAGUE_TOP = 5;

/** One league's rows, ranked within that league and tagged with it, as on its own Leaderboard. */
export type LeagueRows = { league: CombinedLeague; rows: LeaderboardRowData[] };

/** A league's rows after the display settings, and how many they hide. */
export type LeagueBoard = LeagueRows & { hiddenCount: number };

/** A league's section: its rows and the ones it shows. */
export type LeagueSection = LeagueBoard & { shown: LeaderboardRowData[] };

type Membership = Pick<AccountMembership, "leagueId" | "playerId">;

/**
 * All leagues grouped by league (#426): each league's top `top` with its own
 * ranks, and your row when it's further down, the way a phone shows the top 10
 * and you. Your leagues come first, the rest keep their order. `memberships`
 * is the signed-in user's, null signed out.
 */
export function leagueSections(
  boards: readonly LeagueBoard[],
  memberships: readonly Membership[] | null,
  top = LEAGUE_TOP,
): LeagueSection[] {
  const yours = yourRowKeys(memberships ? [...memberships] : null, null);
  const yourLeagues = new Set(memberships?.map((m) => m.leagueId));
  const ordered = [
    ...boards.filter((board) => yourLeagues.has(board.league.id)),
    ...boards.filter((board) => !yourLeagues.has(board.league.id)),
  ];
  return ordered.map((board) => {
    const shown = phoneShownKeys(board.rows.map(leaderboardRowKey), yours, top);
    return { ...board, shown: board.rows.filter((row) => shown.has(leaderboardRowKey(row))) };
  });
}
