import type { Metadata } from "next";
import { INACTIVE_THRESHOLD_DAYS, LEADERBOARD_STREAK_THRESHOLD_DEFAULT } from "@/lib/config";
import { cookies } from "next/headers";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import type { MmrConfig } from "@/lib/types";
import { getNumericConfig, isFeatureEnabled } from "@/lib/featureToggles";
import { buildLeaderboardRows, filterLeaderboard } from "@/lib/leaderboardRows";
import { seasonStatus } from "@/lib/seasonStatus";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";
import ActivityFeed from "@/components/ActivityFeed";
import SeasonRecapBanner from "@/components/SeasonRecap";
import { computeSeasonRecap } from "@/lib/seasonRecap";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Leaderboard | PongHub",
};

const DAY_MS = 86_400_000;

type SearchParams = Record<string, string | string[] | undefined>;

/** A display setting from the URL, else the cookie that remembers it. */
function readFilter(searchParams: SearchParams, cookieValue: string | undefined, name: string): boolean {
  const param = searchParams[name];
  if (param === undefined) return cookieValue === "true";
  return Array.isArray(param) ? param.includes("true") : param === "true";
}

export default async function LeaderboardPage({
  params,
  searchParams,
}: {
  params?: PageParams;
  searchParams?: Promise<SearchParams>;
}) {
  const { playerService, matchService, seasonsService, tournamentService } =
    await getServices(await pageLeague(params));
  const [players, matches, season, seasons, tournaments] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
    seasonsService.listSeasons(),
    tournamentService.listTournaments(),
  ]);

  const latestTournamentWinnerId = tournaments
    .filter((t) => t.status === "completed" && t.winnerId !== undefined)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0]
    ?.winnerId ?? null;
  const placementRulesActive = isFeatureEnabled("placementRules");
  const leaderboardTotalsVisible = isFeatureEnabled("leaderboardMatchTotals");
  const streakThreshold = getNumericConfig(
    process.env.NEXT_PUBLIC_LEADERBOARD_STREAK_THRESHOLD ??
      process.env.NEXT_PUBLIC_STANDINGS_STREAK_THRESHOLD,
    LEADERBOARD_STREAK_THRESHOLD_DEFAULT,
  );

  const resolvedSearchParams = (await searchParams) ?? {};
  const cookieStore = await cookies();
  const filters = {
    hideInactive: readFilter(resolvedSearchParams, cookieStore.get("hideInactive")?.value, "hideInactive"),
    hidePlacement: readFilter(resolvedSearchParams, cookieStore.get("hidePlacement")?.value, "hidePlacement"),
  };

  const now = new Date().getTime();
  const lastPlayedCutoff = now - INACTIVE_THRESHOLD_DAYS * DAY_MS;
  // One window for every "recent change" on the page: the 7-day column and the
  // "Last 7 days" recap both start exactly 7 days ago.
  const windowStartMs = now - 7 * DAY_MS;
  const windowStart = new Date(windowStartMs).toISOString();
  const matchesBeforeWindow = matches.filter((m) => new Date(m.recordedAt).getTime() < windowStartMs);

  const mmrConfig: MmrConfig | undefined = season?.mmr;
  const initialRating = mmrConfig?.initialRating ?? INITIAL_RATING;
  const currentSeasonIdStr = String(season?.id ?? 1);
  const storedEloComplete = players.every(
    (p) => typeof p.seasons?.[currentSeasonIdStr]?.finalElo === "number",
  );
  const ratingByPlayer = storedEloComplete
    ? new Map(players.map((p) => [p.id, p.seasons![currentSeasonIdStr]!.finalElo as number]))
    : calculateEloRatings(players, matches, mmrConfig);

  const rankedRows = buildLeaderboardRows({
    players,
    matches,
    ratingByPlayer,
    ratingWeekAgoByPlayer: calculateEloRatings(players, matchesBeforeWindow, mmrConfig),
    initialRating,
    tournamentWinnerId: latestTournamentWinnerId,
  });
  const { rows: tableRows, hiddenCount } = filterLeaderboard(rankedRows, filters, {
    placementRulesActive,
    lastPlayedCutoff,
  });

  const currentSeasonId = season?.id ?? null;
  const pastSeasons = currentSeasonId
    ? seasons.filter((entry) => Number.isFinite(entry.id) && entry.id < currentSeasonId)
    : [];
  const seasonWinsByPlayerId: Record<number, number[]> = {};
  for (const s of pastSeasons) {
    if (s.seasonWinnerId != null) {
      (seasonWinsByPlayerId[s.seasonWinnerId] ??= []).push(s.id);
    }
  }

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
      tableRows={tableRows}
      hiddenCount={hiddenCount}
      seasonStatus={seasonStatus(season ?? null, rankedRows[0] ?? null, playerNames)}
      leaderboardTotalsVisible={leaderboardTotalsVisible}
      placementRulesActive={placementRulesActive}
      streakThreshold={streakThreshold}
      mmrConfig={mmrConfig}
      lastPlayedCutoff={lastPlayedCutoff}
      seasonWinsByPlayerId={seasonWinsByPlayerId}
      sideContent={
        <>
          <ActivityFeed matches={last10Matches} playerNames={playerNames} />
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
