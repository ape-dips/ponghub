import Link from "next/link";
import { API_BASE_URL } from "@/lib/config";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import type { MatchRecord, Player } from "@/lib/types";
import { isFeatureEnabled } from "@/lib/featureToggles";

type PlayerStats = {
  played: number;
  wins: number;
  opponents: Set<number>;
};

type RatingTier = {
  label: string;
  dotClassName: string;
};

const RANK_STYLE_BY_PLACE: Record<number, string> = {
  1: "text-3xl font-black text-amber-500",
  2: "text-2xl font-extrabold text-zinc-800",
  3: "text-xl font-bold text-zinc-700",
};

const RATING_TIERS: Array<{ min: number; label: string; dotClassName: string }> = [
  { min: 1900, label: "Mythic", dotClassName: "bg-purple-500" },
  { min: 1600, label: "Master", dotClassName: "bg-indigo-500" },
  { min: 1300, label: "Diamond", dotClassName: "bg-sky-500" },
  { min: 1000, label: "Platinum", dotClassName: "bg-cyan-400" },
  { min: 700, label: "Gold", dotClassName: "bg-amber-400" },
  { min: 500, label: "Silver", dotClassName: "bg-zinc-300" },
  { min: 300, label: "Bronze", dotClassName: "bg-amber-700" },
  { min: 0, label: "Iron", dotClassName: "bg-zinc-600" },
];

const getRatingTier = (rating: number): RatingTier => {
  const matchingTier = RATING_TIERS.find((tier) => rating >= tier.min);
  return matchingTier ?? RATING_TIERS[RATING_TIERS.length - 1];
};

const percentageFormatter = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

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

export default async function StandingsPage() {
  const [players, matches] = await Promise.all([getPlayers(), getMatches()]);
  const placementRulesActive = isFeatureEnabled("placementRules");
  const standingsTotalsVisible = isFeatureEnabled("standingsMatchTotals");

  const statsByPlayer = new Map<number, PlayerStats>();

  for (const player of players) {
    statsByPlayer.set(player.id, { played: 0, wins: 0, opponents: new Set<number>() });
  }

  for (const match of matches) {
    const [playerOneId, playerTwoId] = match.players;

    const playerOneStats = statsByPlayer.get(playerOneId);
    const playerTwoStats = statsByPlayer.get(playerTwoId);

    if (playerOneStats) {
      playerOneStats.played += 1;
      playerOneStats.opponents.add(playerTwoId);
      if (match.winner === playerOneId) {
        playerOneStats.wins += 1;
      }
    }

    if (playerTwoStats) {
      playerTwoStats.played += 1;
      playerTwoStats.opponents.add(playerOneId);
      if (match.winner === playerTwoId) {
        playerTwoStats.wins += 1;
      }
    }
  }

  const ratingByPlayer = calculateEloRatings(players, matches);

  const tableRows = players
    .map((player) => {
      const stats =
        statsByPlayer.get(player.id) ?? {
          played: 0,
          wins: 0,
          opponents: new Set<number>(),
        };
      const losses = Math.max(stats.played - stats.wins, 0);
      const rating = ratingByPlayer.get(player.id) ?? INITIAL_RATING;
      const uniqueOpponents = stats.opponents.size;
      const winRate = stats.played > 0 ? stats.wins / stats.played : 0;
      return {
        id: player.id,
        name: player.name,
        title: player.title ?? null,
        played: stats.played,
        wins: stats.wins,
        losses,
        rating,
        uniqueOpponents,
        winRate,
      };
    })
    .filter((row) => {
      if (!placementRulesActive) {
        return true;
      }
      return !(row.played < 10 && row.uniqueOpponents < 5);
    })
    .sort((a, b) => {
      if (b.rating !== a.rating) {
        return b.rating - a.rating;
      }
      return a.name.localeCompare(b.name);
    });

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-6 py-16">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Standings
            </p>
            <h1 className="text-3xl font-semibold text-zinc-900 sm:text-4xl">
              Match performance snapshot
            </h1>
            <p className="text-sm text-zinc-600">
              Player ratings start at 400 and adjust using an ELO system as matches are logged.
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
              href="/history"
              className="inline-flex items-center gap-2 rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
            >
              Match history →
            </Link>
          </div>
        </header>

        <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold text-zinc-900">Overall standings</h2>
              <p className="text-sm text-zinc-600">
                Sorted by current ELO rating. Ties break alphabetically.
              </p>
            </div>
            <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">
              {matches.length} matches tracked
            </p>
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                  <th className="px-3 py-2 text-center">Rank</th>
                  <th className="px-3 py-2">Player</th>
                  <th className="px-3 py-2">ELO</th>
                  <th className="px-3 py-2">Win rate</th>
                  {standingsTotalsVisible ? (
                    <>
                      <th className="px-3 py-2">Played</th>
                      <th className="px-3 py-2">Won</th>
                      <th className="px-3 py-2">Lost</th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm text-zinc-700">
                {tableRows.map((row, index) => {
                  const rank = index + 1;
                  const rankClassName = RANK_STYLE_BY_PLACE[rank] ?? "text-sm font-semibold text-zinc-500";
                  const ratingTier = getRatingTier(row.rating);
                  return (
                    <tr key={row.id} className="hover:bg-zinc-50">
                      <td className="px-3 py-3 text-center">
                        <span className={`inline-block leading-none ${rankClassName}`}>{rank}</span>
                      </td>
                      <td className="px-3 py-3 text-base text-zinc-900">
                        <div className="flex flex-col">
                          <Link
                            href={`/players/insights?player=${row.id}`}
                            className="font-semibold underline-offset-4 hover:underline"
                          >
                            {row.name}
                          </Link>
                          {row.title && (
                            <span
                              className="text-xs font-medium text-zinc-500"
                              title={row.title.description ?? undefined}
                            >
                              {row.title.name}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-semibold text-zinc-900">
                        <span className="flex items-center gap-2">
                          <span
                            className={`h-3 w-3 rounded-full ${ratingTier.dotClassName}`}
                            aria-hidden="true"
                          />
                          <span className="sr-only">{ratingTier.label} tier</span>
                          {Math.round(row.rating)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-semibold text-zinc-700">
                          {percentageFormatter.format(row.winRate)}
                        </span>
                      </td>
                      {standingsTotalsVisible ? (
                        <>
                          <td className="px-3 py-3">
                            <Link
                              href={`/players/insights?player=${row.id}&tab=head-to-head&sort=games`}
                              className="font-semibold text-zinc-700 underline-offset-4 hover:text-zinc-900 hover:underline"
                              aria-label={`View ${row.name}'s head-to-head tab sorted by games played`}
                            >
                              {row.played}
                            </Link>
                          </td>
                          <td className="px-3 py-3">
                            <Link
                              href={`/players/insights?player=${row.id}&tab=head-to-head&sort=wins`}
                              className="font-semibold text-emerald-600 underline-offset-4 hover:text-emerald-700 hover:underline"
                              aria-label={`View ${row.name}'s head-to-head tab sorted by wins`}
                            >
                              {row.wins}
                            </Link>
                          </td>
                          <td className="px-3 py-3">
                            <Link
                              href={`/players/insights?player=${row.id}&tab=head-to-head&sort=losses`}
                              className="font-semibold text-rose-600 underline-offset-4 hover:text-rose-700 hover:underline"
                              aria-label={`View ${row.name}'s head-to-head tab sorted by losses`}
                            >
                              {row.losses}
                            </Link>
                          </td>
                        </>
                      ) : null}
                    </tr>
                  );
                })}
                {tableRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-6 text-center text-sm text-zinc-500"
                    >
                      No players or matches found. Add a match to populate standings.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
