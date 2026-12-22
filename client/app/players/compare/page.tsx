import type { Metadata } from "next";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
import { buildHeadToHead } from "@/lib/playerStats";
import type { MmrConfig } from "@/lib/types";
import PageWrapper from "@/components/PageWrapper";
import PlayerCompareClient from "@/components/PlayerCompareClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Compare Players | PongHub",
};

function parsePlayerId(value: string | string[] | undefined): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isNaN(parsed) ? undefined : parsed;
}

type PageProps = {
  params?: PageParams;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PlayerComparePage({ params, searchParams }: PageProps) {
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const { playerService, matchService, seasonsService } = await getServices(await pageLeague(params));
  const [players, matches, season, resolvedSearchParams] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
    searchParams ?? Promise.resolve({} as Record<string, string | string[] | undefined>),
  ]);

  const mmrConfig: MmrConfig | undefined = season?.mmr;

  const playerAId = parsePlayerId(resolvedSearchParams.a);
  const playerBId = parsePlayerId(resolvedSearchParams.b);

  const getPlayerName = (id: number): string | undefined =>
    players.find((p) => p.id === id)?.name;

  const headToHead =
    playerAId != null && playerBId != null
      ? buildHeadToHead(playerAId, playerBId, matches, getPlayerName)
      : {
          totalMatches: 0,
          playerOneWins: 0,
          playerTwoWins: 0,
          playerOneWinRate: 0,
          playerTwoWinRate: 0,
          lastGame: null,
        };

  return (
    <PageWrapper title="Compare Players" leagueName={leagueName ?? undefined} className="max-w-4xl">
      <PlayerCompareClient
        players={players}
        matches={matches}
        mmrConfig={mmrConfig}
        now={new Date().getTime()}
        initialPlayerAId={playerAId}
        initialPlayerBId={playerBId}
        headToHead={headToHead}
      />
    </PageWrapper>
  );
}
