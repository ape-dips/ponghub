import type { Metadata } from "next";
import PlayerManager from "@/components/PlayerManager";
import PageWrapper from "@/components/PageWrapper";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { listedPlayers } from "@/lib/listedPlayers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Players | PongHub",
};

export default async function PlayersPage({ params }: { params?: PageParams }) {
  const { playerService } = await getServices(await pageLeague(params));
  // Hidden players (their account left the league, #332) stay in history, not in this list.
  const players = listedPlayers(playerService.listPlayers());

  return (
    <PageWrapper title="Players" className="max-w-3xl">
      <PlayerManager initialPlayers={players} />
    </PageWrapper>
  );
}
