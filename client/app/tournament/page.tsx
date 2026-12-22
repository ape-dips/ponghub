import type { Metadata } from "next";
import PageWrapper from "@/components/PageWrapper";
import { TournamentListClient } from "@/components/tournament/TournamentListClient";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tournaments | PongHub",
};

export default async function TournamentPage({ params }: { params?: PageParams }) {
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const { tournamentService, playerService, seasonsService } = await getServices(await pageLeague(params));
  const [tournaments, players, season] = await Promise.all([
    tournamentService.listTournaments(),
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
  ]);

  const currentSeasonId = String(season?.id ?? "1");

  return (
    <PageWrapper title="Tournaments" leagueName={leagueName ?? undefined} className="max-w-6xl">
      <TournamentListClient
        initialTournaments={tournaments}
        players={players}
        currentSeasonId={currentSeasonId}
      />
    </PageWrapper>
  );
}
