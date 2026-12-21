import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { VoiceRecorder } from "@/components/voice/VoiceRecorder";
import { getServices } from "@/lib/server/services/factory";
import { leagueHref } from "@/lib/leaguePaths";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Record by Voice | PongHub",
};

/** The wall tablet by the table: full screen, no site header or nav (AppShell leaves them out here). Also inside a league (#301). */
export default async function VoicePage({ params }: { params?: PageParams }) {
  const { playerService, seasonsService } = await getServices(await pageLeague(params));
  const leagueId = (await params)?.league;
  const [players, season] = await Promise.all([playerService.listPlayers(), seasonsService.getActiveSeason()]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col items-center gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="font-display text-4xl uppercase tracking-wide text-foreground lg:text-6xl">Record by Voice</h1>
      <VoiceRecorder players={players} mmrConfig={season?.mmr} />
      {/* The way back to the site: this page has no header or nav. A tablet is touch only, so 44px at every width. */}
      <Link href={leagueHref(typeof leagueId === "string" ? leagueId : null, "/match")} className={buttonVariants({ variant: "ghost", className: "mt-auto min-h-11 text-muted-foreground" })}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        Record Match
      </Link>
    </main>
  );
}
