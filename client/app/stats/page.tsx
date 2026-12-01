import type { Metadata } from "next";
import type { LucideIcon } from "lucide-react";
import { Activity, Flame, Repeat, Swords, TrendingUp, Trophy, Zap } from "lucide-react";
import { getServices } from "@/lib/server/services/factory";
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
  /** Smaller text after the value, e.g. " vs Jim". */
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
        <p className="text-sm text-muted-foreground">No data yet</p>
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
      label: "Highest ELO Ever",
      icon: Trophy,
      playerName: stats.highestEloEver?.playerName ?? null,
      value: stats.highestEloEver
        ? Math.round(stats.highestEloEver.elo).toString()
        : null,
    },
    {
      label: "Biggest Single Gain",
      icon: TrendingUp,
      playerName: stats.biggestSingleGain?.playerName ?? null,
      value: stats.biggestSingleGain ? `+${Math.round(stats.biggestSingleGain.gain)}` : null,
      detail: stats.biggestSingleGain ? ` vs ${stats.biggestSingleGain.opponentName}` : undefined,
    },
    {
      label: "Most Lopsided Win",
      icon: Zap,
      playerName: stats.mostLopsidedWin?.winnerName ?? null,
      value: stats.mostLopsidedWin?.score ?? null,
      detail: stats.mostLopsidedWin ? ` vs ${stats.mostLopsidedWin.loserName}` : undefined,
    },
    {
      label: "Longest Win Streak",
      icon: Flame,
      playerName: stats.longestWinStreak?.playerName ?? null,
      value: stats.longestWinStreak ? String(stats.longestWinStreak.count) : null,
      detail: " in a row",
    },
    {
      label: "Most Played Head-to-Head",
      icon: Repeat,
      playerName: stats.mostPlayedMatchup
        ? `${stats.mostPlayedMatchup.playerOneName} vs ${stats.mostPlayedMatchup.playerTwoName}`
        : null,
      value: stats.mostPlayedMatchup ? String(stats.mostPlayedMatchup.count) : null,
      detail: " matches",
    },
    {
      label: "Most Active Player",
      icon: Activity,
      playerName: stats.mostActivePlayer?.playerName ?? null,
      value: stats.mostActivePlayer ? String(stats.mostActivePlayer.matchCount) : null,
      detail: " matches",
    },
    {
      label: "Most Upsets",
      icon: Swords,
      playerName: stats.mostUpsets?.playerName ?? null,
      value: stats.mostUpsets ? String(stats.mostUpsets.upsetCount) : null,
      detail: stats.mostUpsets?.upsetCount === 1 ? " upset" : " upsets",
    },
  ];
}

export default async function StatsPage() {
  const { playerService, matchService, seasonsService } = await getServices();
  const players = playerService.listPlayers();
  const matches = matchService.listMatches();
  const mmrConfig = seasonsService.getMmrConfig();
  const stats = computeGlobalStats(players, matches, mmrConfig);
  const cards = buildCards(stats);

  return (
    <PageWrapper title="Hall of Fame" description="All-time records from match history." className="max-w-6xl">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <StatCard key={card.label} {...card} />
        ))}
      </div>
    </PageWrapper>
  );
}
