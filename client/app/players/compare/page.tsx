import type { Metadata } from "next";
import { getServices } from "@/lib/server/services/factory";
import { buildHeadToHead } from "@/lib/playerStats";
import type { MmrConfig } from "@/lib/types";
import PlayerCompareClient from "@/components/PlayerCompareClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Compare Players — PongHub",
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
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PlayerComparePage({ searchParams }: PageProps) {
  const { playerService, matchService, seasonsService } = await getServices();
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
    <div className="flex min-h-screen flex-col bg-background">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Compare Players</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select two players to compare their ELO history and stats side by side.
          </p>
        </div>
        <PlayerCompareClient
          players={players}
          matches={matches}
          mmrConfig={mmrConfig}
          initialPlayerAId={playerAId}
          initialPlayerBId={playerBId}
          headToHead={headToHead}
        />
      </main>
    </div>
  );
}
