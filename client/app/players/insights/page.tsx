import type { Metadata } from "next";
import PlayerInsights from "@/components/PlayerInsights";
import { getServices } from "@/lib/server/services/factory";
import type { MmrConfig } from "@/lib/types";

type HeadToHeadSortParam = "games" | "wins" | "losses";

type PageProps = {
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

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const resolvedSearchParams = (await searchParams) ?? {};
  const selectedPlayerId = parsePlayerId(resolvedSearchParams);
  if (selectedPlayerId === undefined) {
    return { title: "Player Insights | Ponghub" };
  }

  const { playerService } = await getServices();
  const players = await playerService.listPlayers();
  const selectedPlayer = players.find((player) => player.id === selectedPlayerId);
  return {
    title: selectedPlayer ? `${selectedPlayer.name} | Ponghub` : "Player Insights | Ponghub",
  };
}

export default async function PlayerInsightsPage({ searchParams }: PageProps) {
  const { playerService, matchService, seasonsService } = await getServices();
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
    <div className="flex min-h-screen flex-col bg-background">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-6 py-16">
        <PlayerInsights
          players={players}
          matches={matches}
          mmrConfig={mmrConfig}
          initialPlayerId={initialPlayerId}
          initialHeadToHeadSort={initialHeadToHeadSort}
        />
      </main>
    </div>
  );
}
