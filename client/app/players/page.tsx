import type { Metadata } from "next";
import PlayerManager from "@/components/PlayerManager";
import PageWrapper from "@/components/PageWrapper";
import { getServices } from "@/lib/server/services/factory";
import { pageGroup, type PageParams } from "@/lib/server/pageGroup";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Players | PongHub",
};

export default async function PlayersPage({ params }: { params?: PageParams }) {
  const { playerService } = await getServices(await pageGroup(params));
  const players = await playerService.listPlayers();

  return (
    <PageWrapper title="Players" className="max-w-3xl">
      <PlayerManager initialPlayers={players} />
    </PageWrapper>
  );
}
