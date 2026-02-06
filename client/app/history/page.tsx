import type { Metadata } from "next";
import MatchHistoryManager from "../components/MatchHistoryManager";
import PageWrapper from "../components/PageWrapper";
import { API_BASE_URL } from "@/lib/config";
import type { MatchRecord, Player } from "@/lib/types";

export const metadata: Metadata = {
  title: "Match History | Ponghub",
};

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
    <PageWrapper
      title="Match History"
      description="View and analyze past matches"
      className="max-w-5xl"
    >
      <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <MatchHistoryManager initialMatches={matches} players={players} />
      </article>
    </PageWrapper>
  );
}
