import type { Metadata } from "next";
import Link from "next/link";
import PlayerInsights from "@/app/components/PlayerInsights";
import { API_BASE_URL } from "@/lib/config";
import type { MatchRecord, MmrConfig, Player, Season } from "@/lib/types";

type TabParam = "stats" | "achievements" | "head-to-head";
type HeadToHeadSortParam = "games" | "wins" | "losses";

async function getPlayers(): Promise<Player[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/players`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    return response.json();
  } catch {
    return [];
  }
}

async function getMatches(): Promise<MatchRecord[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/matches`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    return response.json();
  } catch {
    return [];
  }
}

async function getCurrentSeason(): Promise<Season | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/seasons/current`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    return response.json();
  } catch {
    return null;
  }
}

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

function parseInitialTab(searchParams: Record<string, string | string[] | undefined>): TabParam | undefined {
  const raw = searchParams.tab;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) {
    return undefined;
  }

  if (value === "achievements" || value === "head-to-head" || value === "stats") {
    return value;
  }

  return undefined;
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

  const players = await getPlayers();
  const selectedPlayer = players.find((player) => player.id === selectedPlayerId);
  return {
    title: selectedPlayer ? `${selectedPlayer.name} | Ponghub` : "Player stats | Ponghub",
  };
}

export default async function PlayerStatsPage({ searchParams }: PageProps) {
  const [players, matches, season] = await Promise.all([getPlayers(), getMatches(), getCurrentSeason()]);

  const resolvedSearchParamsRaw =
    searchParams && isPromise<Record<string, string | string[] | undefined>>(searchParams)
      ? await searchParams
      : searchParams;

  const resolvedSearchParams = (
    resolvedSearchParamsRaw ?? {}
  ) as Record<string, string | string[] | undefined>;

  const initialPlayerId = parsePlayerId(resolvedSearchParams);
  const initialTab = parseInitialTab(resolvedSearchParams);
  const initialHeadToHeadSort = parseHeadToHeadSort(resolvedSearchParams);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-6 py-16">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Player stats
            </p>
            <h1 className="text-3xl font-semibold text-zinc-900 sm:text-4xl">
              Deep dive on rivalries
            </h1>
            <p className="text-sm text-zinc-600">
              Surface nemeses, streaks, and rating swings for every ping-pong warrior.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
            >
              ← Back to recording
            </Link>
            <Link
              href="/players"
              className="inline-flex items-center gap-2 rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
            >
              Manage players →
            </Link>
            <Link
              href="/leaderboard"
              className="inline-flex items-center gap-2 rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
            >
              Leaderboard →
            </Link>
            <Link
              href="/history"
              className="inline-flex items-center gap-2 rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
            >
              Match history →
            </Link>
          </div>
        </header>

        <PlayerInsights
          players={players}
          matches={matches}
          mmrConfig={mmrConfig}
          initialPlayerId={initialPlayerId}
          initialTab={initialTab}
          initialHeadToHeadSort={initialHeadToHeadSort}
        />
      </main>
    </div>
  );
}
