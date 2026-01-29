import MatchResultForm from "./MatchResultForm";
import { API_BASE_URL } from "@/lib/config";
import type { MmrConfig, Player, Season } from "@/lib/types";

type MatchReportPageProps = {
  searchParams?:
    | Promise<{ [key: string]: string | string[] | undefined }>
    | { [key: string]: string | string[] | undefined };
};

function isPromise<T>(value: unknown): value is Promise<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "then" in (value as Record<string, unknown>) &&
    typeof (value as Record<string, unknown>).then === "function"
  );
}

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

export default async function MatchReportPage({
  searchParams,
}: MatchReportPageProps) {
  const [players, season] = await Promise.all([getPlayers(), getCurrentSeason()]);
  const resolvedSearchParamsRaw =
    searchParams && isPromise<Record<string, string | string[] | undefined>>(searchParams)
      ? await searchParams
      : searchParams;

  const resolvedSearchParams = (
    resolvedSearchParamsRaw ?? {}
  ) as Record<string, string | string[] | undefined>;

  const playerOneParam = Array.isArray(resolvedSearchParams.playerOne)
    ? resolvedSearchParams.playerOne[0]
    : resolvedSearchParams.playerOne;
  const playerTwoParam = Array.isArray(resolvedSearchParams.playerTwo)
    ? resolvedSearchParams.playerTwo[0]
    : resolvedSearchParams.playerTwo;

  const parsedPlayerOne =
    typeof playerOneParam === "string"
      ? Number.parseInt(playerOneParam, 10)
      : NaN;
  const parsedPlayerTwo =
    typeof playerTwoParam === "string"
      ? Number.parseInt(playerTwoParam, 10)
      : NaN;

  const initialPlayerOneId = Number.isNaN(parsedPlayerOne)
    ? undefined
    : parsedPlayerOne;
  const initialPlayerTwoId = Number.isNaN(parsedPlayerTwo)
    ? undefined
    : parsedPlayerTwo;
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-6 py-16">
        <section className="grid gap-8 rounded-3xl border border-dashed border-zinc-300 bg-white/60 p-10 text-center shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Match in progress
          </p>
          <h1 className="text-4xl font-semibold text-zinc-900">
            Log how the battle ended
          </h1>
          <p className="mx-auto max-w-2xl text-base text-zinc-600">
            Keep the bragging rights straight by jotting down the final score once the last
            rally lands.
          </p>
          <div className="mx-auto h-32 w-full max-w-2xl rounded-2xl bg-linear-to-br from-zinc-200 via-white to-zinc-300" />
        </section>

        <MatchResultForm
          players={players}
          mmrConfig={mmrConfig}
          initialPlayerOneId={initialPlayerOneId}
          initialPlayerTwoId={initialPlayerTwoId}
        />
      </main>
    </div>
  );
}
