import type { Metadata } from "next";
import PlayerManager from "@/components/PlayerManager";
import PageWrapper from "@/components/PageWrapper";
import { createServices } from "@/lib/server/services/factory";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Players | Ponghub",
};

export default async function PlayersPage() {
  const { playerService } = await createServices();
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
