import Link from "next/link";
import MatchHistoryManager from "../components/MatchHistoryManager";
import { API_BASE_URL } from "@/lib/config";
import type { MatchRecord, Player } from "@/lib/types";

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

export default async function MatchHistoryPage() {
  const [players, matches] = await Promise.all([getPlayers(), getMatches()]);

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-6 py-16">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Match history
            </p>
            <h1 className="text-3xl font-semibold text-zinc-900 sm:text-4xl">
              Every rally logged so far
            </h1>
            <p className="text-sm text-zinc-600">
              Review past clashes, update mistakes, or clean up results.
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
          </div>
        </header>

        <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
          <MatchHistoryManager initialMatches={matches} players={players} />
        </section>
      </main>
    </div>
  );
}
