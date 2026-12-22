import type { Metadata } from "next";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { filterLeaderboard } from "@/lib/leaderboardRows";
import { leagueLeaderboard, seasonWinsByPlayer, weekAgo } from "@/lib/leaderboardSeason";
import { seasonStatus } from "@/lib/seasonStatus";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";
import ActivityFeed from "@/components/ActivityFeed";
import SeasonRecapBanner from "@/components/SeasonRecap";
import { computeSeasonRecap } from "@/lib/seasonRecap";
import CombinedLeaderboard from "./CombinedLeaderboard";
import { leaderboardDisplay, type SearchParams } from "./displaySettings";
import { homeMetadata } from "./metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = homeMetadata;

export default async function LeaderboardPage({
  params,
  searchParams,
}: {
  params?: PageParams;
  searchParams?: Promise<SearchParams>;
}) {
  // With accounts on, `/` is every league together (#333); a league's own stays at /league/<id>.
  if (isFeatureEnabled("accounts") && (await params)?.league === undefined) {
    return <CombinedLeaderboard searchParams={searchParams} />;
  }
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const { playerService, matchService, seasonsService, tournamentService } = await getServices(await pageLeague(params));
  const [players, matches, season, seasons, tournaments] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
    seasonsService.listSeasons(),
    tournamentService.listTournaments(),
  ]);

  const now = new Date().getTime();
  const { filters, showAllOnPhones, placementRulesActive, leaderboardTotalsVisible, streakThreshold, lastPlayedCutoff } =
    await leaderboardDisplay(searchParams, now);
  // One window for every "recent change" on the page: the 7-day column and the
  // "Last 7 days" recap both start exactly 7 days ago.
  const windowStart = new Date(weekAgo(now)).toISOString();
  const { rows: rankedRows, mmrConfig } = leagueLeaderboard({ players, matches, season, tournaments, now });
  const { rows: tableRows, hiddenCount } = filterLeaderboard(rankedRows, filters, {
    placementRulesActive,
    lastPlayedCutoff,
  });

  const seasonWinsByPlayerId = seasonWinsByPlayer(seasons, season?.id ?? null);

  const last10Matches = [...matches]
    .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
    .slice(0, 10);

  const playerNames: Record<number, string> = {};
  for (const player of players) {
    playerNames[player.id] = player.name;
  }

  const seasonRecap = computeSeasonRecap(players, matches, windowStart, mmrConfig);

  return (
    <LeaderboardClient
      leagueName={leagueName ?? undefined}
      tableRows={tableRows}
      hiddenCount={hiddenCount}
      seasonStatus={seasonStatus(season ?? null, rankedRows[0] ?? null, playerNames)}
      leaderboardTotalsVisible={leaderboardTotalsVisible}
      placementRulesActive={placementRulesActive}
      streakThreshold={streakThreshold}
      mmrConfig={mmrConfig}
      lastPlayedCutoff={lastPlayedCutoff}
      seasonWinsByPlayerId={seasonWinsByPlayerId}
      showAllOnPhones={showAllOnPhones}
      sideContent={
        <>
          <ActivityFeed matches={last10Matches} playerNames={playerNames} now={now} />
          <SeasonRecapBanner
            recap={seasonRecap}
            seasonName={season?.name ?? null}
            seasonNumber={season?.id ?? 1}
            title="Last 7 days"
          />
        </>
      }
    />
  );
}
