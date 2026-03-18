import type { Metadata } from "next";
import PageWrapper from "@/components/PageWrapper";
import { TournamentListClient } from "@/components/tournament/TournamentListClient";
import { createServices } from "@/lib/server/services/factory";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tournaments | Ponghub",
};

export default async function TournamentPage() {
  const { tournamentService, playerService, seasonsService } = await createServices();
  const [tournaments, players, season] = await Promise.all([
    tournamentService.listTournaments(),
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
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
