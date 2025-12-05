import MatchSetupForm from "./MatchSetupForm";
import { API_BASE_URL } from "@/lib/config";
import type { Player } from "@/lib/types";

async function getPlayers(): Promise<Player[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/players`, {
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

export default async function MatchPage() {
  const players = await getPlayers();

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-6 py-16">
        <MatchSetupForm players={players} />
      </main>
    </div>
  );
}
