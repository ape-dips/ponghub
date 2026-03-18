import type { Metadata } from "next";
import PageWrapper from "@/components/PageWrapper";
import { TournamentListClient } from "@/components/tournament/TournamentListClient";
import { API_BASE_URL, apiFetch } from "@/lib/config";
import type { Tournament, Player, Season } from "@/lib/types";

export const metadata: Metadata = {
  title: "Tournaments | Ponghub",
};

async function getTournaments(): Promise<Tournament[]> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/tournaments`, { cache: "no-store" });
    if (!response.ok) return [];
    return response.json();
  } catch {
    return [];
  }
}

async function getPlayers(): Promise<Player[]> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/players`, { cache: "no-store" });
    if (!response.ok) return [];
    return response.json();
  } catch {
    return [];
  }
}

async function getCurrentSeason(): Promise<Season | null> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/seasons/current`, { cache: "no-store" });
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

export default async function TournamentPage() {
  const [tournaments, players, season] = await Promise.all([
    getTournaments(),
    getPlayers(),
    getCurrentSeason(),
  ]);

  const currentSeasonId = String(season?.id ?? "1");

  return (
    <PageWrapper title="Tournaments" className="max-w-5xl">
      <TournamentListClient
        initialTournaments={tournaments}
        players={players}
        currentSeasonId={currentSeasonId}
      />
    </PageWrapper>
  );
}
