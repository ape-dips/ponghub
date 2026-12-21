import { Mic } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import MatchResultForm from "./report/MatchResultForm";
import PageWrapper from "@/components/PageWrapper";
import { buttonVariants } from "@/components/ui/button";
import { getServices } from "@/lib/server/services/factory";
import { leagueHref } from "@/lib/leaguePaths";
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
  const leagueId = (await params)?.league;
  const [players, season] = await Promise.all([
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
  ]);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <PageWrapper title="Record Match" className="max-w-xl">
      <Link
        href={leagueHref(typeof leagueId === "string" ? leagueId : null, "/match/voice")}
        className={buttonVariants({ variant: "outline", size: "sm", className: "self-start" })}
      >
        <Mic className="size-4" aria-hidden="true" />
        Record by voice
      </Link>
      <MatchResultForm
        players={players}
        mmrConfig={mmrConfig}
        initialPlayerOneId={defaultP1 ?? undefined}
        initialPlayerTwoId={defaultP2 ?? undefined}
      />
    </PageWrapper>
  );
}
