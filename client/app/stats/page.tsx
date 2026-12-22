import type { Metadata } from "next";
import type { LucideIcon } from "lucide-react";
import { Activity, Flame, Repeat, Swords, TrendingUp, Trophy, Zap } from "lucide-react";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
import { computeGlobalStats } from "@/lib/globalStats";
import type { GlobalStats } from "@/lib/globalStats";
import { tileStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";
import PageWrapper from "@/components/PageWrapper";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hall of Fame | PongHub",
};

type StatCardProps = {
  label: string;
  icon: LucideIcon;
  playerName: string | null;
  value: string | null;
  /** Smaller text after the value, e.g. " vs Aksel". */
  detail?: string;
};

function StatCard({ label, icon: Icon, playerName, value, detail }: StatCardProps) {
  const id = `record-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <article aria-labelledby={id} className={cn(tileStyle, "flex min-w-0 flex-col gap-2")}>
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-highlight" aria-hidden="true" />
        <h2 id={id} className="text-sm text-muted-foreground">
          {label}
        </h2>
      </div>
      {playerName === null || value === null ? (
        <p className="text-sm text-muted-foreground">No record yet.</p>
      ) : (
        <>
          <p className="break-words">
            <span className="font-stats text-3xl text-foreground">{value}</span>
            {detail ? <span className="text-base text-muted-foreground">{detail}</span> : null}
          </p>
          <p className="break-words text-base font-semibold text-foreground">{playerName}</p>
        </>
      )}
    </article>
  );
}

function buildCards(stats: GlobalStats): StatCardProps[] {
  return [
    {
      label: "Highest ELO",
      icon: Trophy,
      playerName: stats.highestEloEver?.playerName ?? null,
      value: stats.highestEloEver
        ? Math.round(stats.highestEloEver.elo).toString()
        : null,
    },
    {
      label: "Biggest single gain",
      icon: TrendingUp,
      playerName: stats.biggestSingleGain?.playerName ?? null,
      value: stats.biggestSingleGain ? `+${Math.round(stats.biggestSingleGain.gain)}` : null,
      detail: stats.biggestSingleGain ? ` vs ${stats.biggestSingleGain.opponentName}` : undefined,
    },
    {
      label: "Most lopsided win",
      icon: Zap,
      playerName: stats.mostLopsidedWin?.winnerName ?? null,
      value: stats.mostLopsidedWin?.score ?? null,
      detail: stats.mostLopsidedWin ? ` vs ${stats.mostLopsidedWin.loserName}` : undefined,
    },
    {
      label: "Longest win streak",
      icon: Flame,
      playerName: stats.longestWinStreak?.playerName ?? null,
      value: stats.longestWinStreak ? String(stats.longestWinStreak.count) : null,
      detail: " in a row",
    },
    {
      label: "Most played head-to-head",
      icon: Repeat,
      playerName: stats.mostPlayedMatchup
        ? `${stats.mostPlayedMatchup.playerOneName} vs ${stats.mostPlayedMatchup.playerTwoName}`
        : null,
      value: stats.mostPlayedMatchup ? String(stats.mostPlayedMatchup.count) : null,
      detail: " matches",
    },
    {
      label: "Most active player",
      icon: Activity,
      playerName: stats.mostActivePlayer?.playerName ?? null,
      value: stats.mostActivePlayer ? String(stats.mostActivePlayer.matchCount) : null,
      detail: " matches",
    },
    {
      label: "Most upsets",
      icon: Swords,
      playerName: stats.mostUpsets?.playerName ?? null,
      value: stats.mostUpsets ? String(stats.mostUpsets.upsetCount) : null,
      detail: stats.mostUpsets?.upsetCount === 1 ? " upset" : " upsets",
    },
  ];
}

export default async function StatsPage({ params }: { params?: PageParams }) {
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const { playerService, matchService, seasonsService } = await getServices(await pageLeague(params));
  const players = playerService.listPlayers();
  const matches = matchService.listMatches();
  const mmrConfig = seasonsService.getMmrConfig();
  const stats = computeGlobalStats(players, matches, mmrConfig);
  const cards = buildCards(stats);

  return (
    <PageWrapper title="Hall of Fame" leagueName={leagueName ?? undefined} className="max-w-6xl">
      {/* Seven cards that all say "No record yet." would repeat one message seven times. */}
      {matches.length === 0 ? (
        <p className="text-sm text-muted-foreground">No matches recorded yet.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <StatCard key={card.label} {...card} />
          ))}
        </div>
      )}
    </PageWrapper>
  );
}
