import type { Metadata } from "next";
import PageWrapper from "@/components/PageWrapper";
import { TournamentListClient } from "@/components/tournament/TournamentListClient";
import { getServices } from "@/lib/server/services/factory";
import { pageGroup, type PageParams } from "@/lib/server/pageGroup";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tournaments | PongHub",
};

export default async function TournamentPage({ params }: { params?: PageParams }) {
  const { tournamentService, playerService, seasonsService } = await getServices(await pageGroup(params));
  const [tournaments, players, season] = await Promise.all([
    tournamentService.listTournaments(),
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
  ]);

  const currentSeasonId = String(season?.id ?? "1");

  return (
    <PageWrapper title="Tournaments" className="max-w-6xl">
      <TournamentListClient
        initialTournaments={tournaments}
        players={players}
        currentSeasonId={currentSeasonId}
      />
    </PageWrapper>
  );
}
