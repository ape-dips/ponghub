import { Mic } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import MatchResultForm from "./report/MatchResultForm";
import PageWrapper from "@/components/PageWrapper";
import { buttonVariants } from "@/components/ui/button";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import type { MmrConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Record Match | PongHub",
};

export default async function MatchPage({
  params,
  searchParams,
}: {
  params?: PageParams;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = (await searchParams) ?? {};
  const defaultP1 = typeof resolved.p1 === "string" ? Number(resolved.p1) || null : null;
  const defaultP2 = typeof resolved.p2 === "string" ? Number(resolved.p2) || null : null;

  const { playerService, seasonsService } = await getServices(await pageLeague(params));
  // Voice recording has no league-scoped API yet (#301), so only the legacy league's URLs offer it.
  const inLeague = (await params)?.league !== undefined;
  const [players, season] = await Promise.all([
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
  ]);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <PageWrapper title="Record Match" className="max-w-xl">
      {inLeague ? null : (
        <Link href="/match/voice" className={buttonVariants({ variant: "outline", size: "sm", className: "self-start" })}>
          <Mic className="size-4" aria-hidden="true" />
          Record by voice
        </Link>
      )}
      <MatchResultForm
        players={players}
        mmrConfig={mmrConfig}
        initialPlayerOneId={defaultP1 ?? undefined}
        initialPlayerTwoId={defaultP2 ?? undefined}
      />
    </PageWrapper>
  );
}
