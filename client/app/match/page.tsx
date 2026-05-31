import type { Metadata } from "next";
import MatchResultForm from "./report/MatchResultForm";
import PageWrapper from "@/components/PageWrapper";
import { getServices } from "@/lib/server/services/factory";
import type { MmrConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Record Match | Ponghub",
};

export default async function MatchPage() {
  const { playerService, seasonsService } = await getServices();
  const [players, season] = await Promise.all([
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
  ]);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <PageWrapper title="Record Match" className="max-w-4xl">
      <MatchResultForm players={players} mmrConfig={mmrConfig} />
    </PageWrapper>
  );
}
