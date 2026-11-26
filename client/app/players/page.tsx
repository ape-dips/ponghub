import type { Metadata } from "next";
import PlayerManager from "@/components/PlayerManager";
import PageWrapper from "@/components/PageWrapper";
import { getServices } from "@/lib/server/services/factory";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Players | PongHub",
};

export default async function PlayersPage() {
  const { playerService } = await getServices();
  const players = await playerService.listPlayers();

  return (
    <PageWrapper
      title="Players"
      className="max-w-5xl"
    >
      <PlayerManager initialPlayers={players} />
    </PageWrapper>
  );
}
