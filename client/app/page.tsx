import Link from "next/link";
import MatchResultForm from "./match/report/MatchResultForm";
import PingPongAnimation from "./components/PingPongAnimation";
import { API_BASE_URL } from "@/lib/config";
import type { Player } from "@/lib/types";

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

export default async function Home() {
  const players = await getPlayers();

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-6 py-16">
        <PingPongAnimation />
        <div className="match-history-container" data-name="match-recording-card">
          <MatchResultForm players={players} />
          <Link href="/leaderboard" className="leaderboard-tab">
            <span aria-hidden="true" className="leaderboard-tab__icon">
              ★
            </span>
            <span className="leaderboard-tab__label">Leaderboard</span>
          </Link>
          <div className="manager-shortcuts" data-name="match-manager-shortcuts">
            <Link href="/players" className="player-manager-tab">
              <span aria-hidden="true" className="player-manager-tab__icon">
                ☻
              </span>
              <span className="player-manager-tab__label">Manage players</span>
            </Link>
            <Link href="/history" className="match-history-tab">
              <span aria-hidden="true" className="match-history-tab__icon">
                ↺
              </span>
              <span className="match-history-tab__label">Match history</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
