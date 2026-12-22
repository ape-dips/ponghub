import { Mic } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import MatchResultForm from "./report/MatchResultForm";
import PageWrapper from "@/components/PageWrapper";
import { buttonVariants } from "@/components/ui/button";
import { getServices } from "@/lib/server/services/factory";
import { leagueHref } from "@/lib/leaguePaths";
import { listedPlayers } from "@/lib/listedPlayers";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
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

  const leagueName = await pageLeagueNameOrNull(params);
  const { playerService, seasonsService } = await getServices(await pageLeague(params));
  const leagueId = (await params)?.league;
  const [players, season] = await Promise.all([
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
  ]);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <PageWrapper title="Record Match" leagueName={leagueName ?? undefined} className="max-w-xl">
      {/* Until the league has two players, neither way of recording can be sent: say what's missing instead. */}
      {listedPlayers(players).length < 2 ? (
        <p className="text-sm text-muted-foreground">Add players on the Players page to record a match.</p>
      ) : (
        <>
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
        </>
      )}
    </PageWrapper>
  );
}
