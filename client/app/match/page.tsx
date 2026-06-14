import type { Metadata } from "next";
import MatchResultForm from "./report/MatchResultForm";
import PageWrapper from "@/components/PageWrapper";
import { getServices } from "@/lib/server/services/factory";
import type { MmrConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Record Match | Ponghub",
};

export default async function MatchPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = (await searchParams) ?? {};
  const defaultP1 = typeof resolved.p1 === "string" ? Number(resolved.p1) || null : null;
  const defaultP2 = typeof resolved.p2 === "string" ? Number(resolved.p2) || null : null;

  const { playerService, seasonsService } = await getServices();
  const [players, season] = await Promise.all([
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
  ]);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <PageWrapper title="Record Match" className="max-w-4xl">
      <MatchResultForm
        players={players}
        mmrConfig={mmrConfig}
        initialPlayerOneId={defaultP1 ?? undefined}
        initialPlayerTwoId={defaultP2 ?? undefined}
      />
    </PageWrapper>
  );
}
