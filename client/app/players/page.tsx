import type { Metadata } from "next";
import PlayerManager from "@/components/PlayerManager";
import PageWrapper from "@/components/PageWrapper";
import { API_BASE_URL, apiFetch } from "@/lib/config";
import type { Player } from "@/lib/types";

export const metadata: Metadata = {
  title: "Players | Ponghub",
};

async function getPlayers(): Promise<Player[]> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/players`, {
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
    <PageWrapper
      title="Players"
      className="max-w-5xl"
    >
      <PlayerManager initialPlayers={players} />
    </PageWrapper>
  );
}
