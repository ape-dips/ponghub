import type { Metadata } from "next";
import PlayerInsights from "@/components/PlayerInsights";
import { createServices } from "@/lib/server/services/factory";
import type { MmrConfig } from "@/lib/types";

type HeadToHeadSortParam = "games" | "wins" | "losses";

type PageProps = {
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
};

function isPromise<T>(value: unknown): value is Promise<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "then" in (value as Record<string, unknown>) &&
    typeof (value as Record<string, unknown>).then === "function"
  );
}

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

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const resolvedSearchParamsRaw =
    searchParams && isPromise<Record<string, string | string[] | undefined>>(searchParams)
      ? await searchParams
      : searchParams;

  const resolvedSearchParams = (
    resolvedSearchParamsRaw ?? {}
  ) as Record<string, string | string[] | undefined>;

  const selectedPlayerId = parsePlayerId(resolvedSearchParams);
  if (selectedPlayerId === undefined) {
    return { title: "Player stats | Ponghub" };
  }

  const { playerService } = await createServices();
  const players = await playerService.listPlayers();
  const selectedPlayer = players.find((player) => player.id === selectedPlayerId);
  return {
    title: selectedPlayer ? `${selectedPlayer.name} | Ponghub` : "Player stats | Ponghub",
  };
}

export default async function PlayerStatsPage({ searchParams }: PageProps) {
  const { playerService, matchService, seasonsService } = await createServices();
  const [players, matches, season] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
  ]);

  const resolvedSearchParamsRaw =
    searchParams && isPromise<Record<string, string | string[] | undefined>>(searchParams)
      ? await searchParams
      : searchParams;

  const resolvedSearchParams = (
    resolvedSearchParamsRaw ?? {}
  ) as Record<string, string | string[] | undefined>;

  const initialPlayerId = parsePlayerId(resolvedSearchParams);
  const initialHeadToHeadSort = parseHeadToHeadSort(resolvedSearchParams);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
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
