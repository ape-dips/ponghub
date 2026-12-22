import type { Metadata } from "next";
import PageWrapper from "@/components/PageWrapper";
import PlayerInsights from "@/components/PlayerInsights";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
import { leaguePageTitle } from "@/lib/leagueTitle";
import type { MmrConfig } from "@/lib/types";

type HeadToHeadSortParam = "games" | "wins" | "losses";

type PageProps = {
  params?: PageParams;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function parsePlayerId(searchParams: Record<string, string | string[] | undefined>): number | undefined {
  const raw = searchParams.player;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }

  const parsed = Number.parseInt(trimmed, 10);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function parseHeadToHeadSort(
  searchParams: Record<string, string | string[] | undefined>,
): HeadToHeadSortParam | undefined {
  const raw = searchParams.sort;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) {
    return undefined;
  }

  if (value === "games" || value === "wins" || value === "losses") {
    return value;
  }

  return undefined;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  // First, so an unknown league is a 404 with the 404 page's title (#449).
  const leagueName = await pageLeagueNameOrNull(params);
  const resolvedSearchParams = (await searchParams) ?? {};
  const selectedPlayerId = parsePlayerId(resolvedSearchParams);
  if (selectedPlayerId === undefined) {
    return { title: leaguePageTitle("Player Insights", leagueName) };
  }

  const { playerService } = await getServices(await pageLeague(params));
  const players = await playerService.listPlayers();
  const selectedPlayer = players.find((player) => player.id === selectedPlayerId);
  return {
    title: leaguePageTitle(selectedPlayer ? selectedPlayer.name : "Player Insights", leagueName),
  };
}

export default async function PlayerInsightsPage({ params, searchParams }: PageProps) {
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const { playerService, matchService, seasonsService } = await getServices(await pageLeague(params));
  const [players, matches, season, resolvedSearchParams] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
    searchParams ?? Promise.resolve({}),
  ]);

  const initialPlayerId = parsePlayerId(resolvedSearchParams);
  const initialHeadToHeadSort = parseHeadToHeadSort(resolvedSearchParams);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <PageWrapper title="Player Insights" leagueName={leagueName ?? undefined} className="max-w-6xl">
      <PlayerInsights
        players={players}
        matches={matches}
        mmrConfig={mmrConfig}
        now={new Date().getTime()}
        initialPlayerId={initialPlayerId}
        initialHeadToHeadSort={initialHeadToHeadSort}
      />
    </PageWrapper>
  );
}
