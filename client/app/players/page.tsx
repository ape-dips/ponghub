import PlayerManager from "../components/PlayerManager";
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

export default async function PlayersPage() {
  const players = await getPlayers();

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-6 py-16">
        <PlayerManager initialPlayers={players} />
      </main>
    </div>
  );
}
