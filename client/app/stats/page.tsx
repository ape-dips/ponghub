import type { Metadata } from "next";
import type { LucideIcon } from "lucide-react";
import { Activity, Flame, Repeat, Swords, TrendingUp, Trophy, Zap } from "lucide-react";
import { getServices } from "@/lib/server/services/factory";
import { computeGlobalStats } from "@/lib/globalStats";
import type { GlobalStats } from "@/lib/globalStats";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hall of Fame | PongHub",
};

type StatCardProps = {
  label: string;
  icon: LucideIcon;
  playerName: string | null;
  value: string | null;
};

function StatCard({ label, icon: Icon, playerName, value }: StatCardProps) {
  const isEmpty = playerName === null || value === null;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-2">
        <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {label}
        </span>
      </div>
      {isEmpty ? (
        <p className="text-sm text-muted-foreground">No data yet</p>
      ) : (
        <div className="flex flex-col gap-1">
          <p className="font-stats text-2xl font-medium text-highlight">{value}</p>
          <p className="text-sm text-foreground">{playerName}</p>
        </div>
      )}
    </div>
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
      value: stats.biggestSingleGain
        ? `+${Math.round(stats.biggestSingleGain.gain)} vs ${stats.biggestSingleGain.opponentName}`
        : null,
    },
    {
      label: "Most Lopsided Win",
      icon: Zap,
      playerName: stats.mostLopsidedWin?.winnerName ?? null,
      value: stats.mostLopsidedWin
        ? `${stats.mostLopsidedWin.score} vs ${stats.mostLopsidedWin.loserName}`
        : null,
    },
    {
      label: "Longest Win Streak",
      icon: Flame,
      playerName: stats.longestWinStreak?.playerName ?? null,
      value: stats.longestWinStreak
        ? `${stats.longestWinStreak.count} in a row`
        : null,
    },
    {
      label: "Most Played Head-to-Head",
      icon: Repeat,
      playerName: stats.mostPlayedMatchup
        ? `${stats.mostPlayedMatchup.playerOneName} vs ${stats.mostPlayedMatchup.playerTwoName}`
        : null,
      value: stats.mostPlayedMatchup
        ? `${stats.mostPlayedMatchup.count} matches`
        : null,
    },
    {
      label: "Most Active Player",
      icon: Activity,
      playerName: stats.mostActivePlayer?.playerName ?? null,
      value: stats.mostActivePlayer
        ? `${stats.mostActivePlayer.matchCount} matches`
        : null,
    },
    {
      label: "Most Upsets",
      icon: Swords,
      playerName: stats.mostUpsets?.playerName ?? null,
      value: stats.mostUpsets
        ? `${stats.mostUpsets.upsetCount} upset${stats.mostUpsets.upsetCount !== 1 ? "s" : ""}`
        : null,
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
    <div className="flex min-h-screen flex-col bg-background">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-6 py-16">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-4xl uppercase tracking-wide text-foreground">
            Hall of Fame
          </h1>
          <p className="text-sm text-muted-foreground">All-time records from match history.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <StatCard
              key={card.label}
              label={card.label}
              icon={card.icon}
              playerName={card.playerName}
              value={card.value}
            />
          ))}
        </div>
      </main>
    </div>
  );
}
