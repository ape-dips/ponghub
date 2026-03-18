import MatchResultForm from "./report/MatchResultForm";
import { API_BASE_URL, apiFetch } from "@/lib/config";
import type { MmrConfig, Player, Season } from "@/lib/types";

async function getPlayers(): Promise<Player[]> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/players`, {
      // Disable caching so we always see fresh data from the Flask mock.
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
    const response = await apiFetch(`${API_BASE_URL}/seasons/current`, {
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

export default async function MatchPage() {
  const [players, season] = await Promise.all([getPlayers(), getCurrentSeason()]);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-6 py-16">
        <MatchResultForm players={players} mmrConfig={mmrConfig} />
      </main>
    </div>
  );
}
