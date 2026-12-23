import "server-only";

import { GroupRegistry } from "@/lib/server/groupRegistry";
import { groupRef } from "@/lib/server/groups";
import { getServices } from "@/lib/server/services/factory";
import { rankByRating } from "@/lib/leaderboardRanks";
import { leagueLeaderboard, seasonWinsByPlayer } from "@/lib/leaderboardSeason";
import { seasonStatus } from "@/lib/seasonStatus";
import { leaderboardRowKey, type CombinedLeague, type LeaderboardRowData } from "@/lib/leaderboardRows";
import type { LeagueRows } from "@/lib/leaderboardGroups";

export type CombinedLeaderboard = {
  /** Every league's players, each ranked against everyone by their own league's ELO. */
  rows: LeaderboardRowData[];
  /** Each league's id, name and active season settings (its rating tiers depend on them). */
  leagues: CombinedLeague[];
  /** Each league's rows on their own, ranked within the league as on its Leaderboard (#426). */
  boards: LeagueRows[];
  /** Past seasons won, by row key (leaderboardRowKey). */
  seasonWins: Record<string, number[]>;
};

/**
 * The combined Leaderboard (#333): every league in the registry, the legacy one
 * included. Each league's rows are built exactly as on its own Leaderboard
 * (leagueLeaderboard), from its own namespace, then tagged with the league and
 * ranked together. Leagues don't play each other, so the combined order is only
 * for fun; ratings are never mixed. `boards` keeps each league's rows with their
 * own ranks, for All leagues grouped by league (#426), with the league's season status for when it's shown alone (#476).
 */
export async function combinedLeaderboard(now = Date.now()): Promise<CombinedLeaderboard> {
  const records = await new GroupRegistry().list();
  const perLeague = await Promise.all(
    records.map(async (record) => {
      const { playerService, matchService, seasonsService, tournamentService } = await getServices(groupRef(record.id));
      const season = seasonsService.getActiveSeason();
      const players = playerService.listPlayers();
      const { rows, mmrConfig } = leagueLeaderboard({
        players,
        matches: matchService.listMatches(),
        season,
        tournaments: tournamentService.listTournaments(),
        now,
      });
      const wins = seasonWinsByPlayer(seasonsService.listSeasons(), season?.id ?? null);
      const league = { id: record.id, name: record.name };
      return {
        league: { ...league, mmrConfig: mmrConfig ?? null },
        rows: rows.map((row) => ({ ...row, league })),
        // The line above the table when All leagues shows this league alone (#476).
        status: seasonStatus(season ?? null, rows[0] ?? null, Object.fromEntries(players.map((p) => [p.id, p.name]))),
        wins: rows.flatMap((row) => (wins[row.id] ? [[leaderboardRowKey({ id: row.id, league }), wins[row.id]] as const] : [])),
      };
    }),
  );
  return {
    rows: rankByRating(perLeague.flatMap((l) => l.rows)),
    leagues: perLeague.map((l) => l.league),
    boards: perLeague.map((l) => ({ league: l.league, rows: l.rows, seasonStatus: l.status })),
    seasonWins: Object.fromEntries(perLeague.flatMap((l) => l.wins)),
  };
}
