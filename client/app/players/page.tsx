import type { Metadata } from "next";
import PlayerManager from "@/components/PlayerManager";
import PageWrapper from "@/components/PageWrapper";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
import { listedPlayers } from "@/lib/listedPlayers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Players | PongHub",
};

export default async function PlayersPage({ params }: { params?: PageParams }) {
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const { playerService } = await getServices(await pageLeague(params));
  // Hidden players (their account left the league, #332) stay in history, not in this list.
  const players = listedPlayers(playerService.listPlayers());

  return (
    <PageWrapper title="Players" leagueName={leagueName ?? undefined} className="max-w-3xl">
      <PlayerManager initialPlayers={players} />
    </PageWrapper>
  );
}
