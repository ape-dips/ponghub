import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Activity, Flame, Repeat, Swords, TrendingUp, Trophy, Zap } from "lucide-react";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
import { computeGlobalStats } from "@/lib/globalStats";
import type { GlobalStats } from "@/lib/globalStats";
import { holderFactory, type Holder } from "@/lib/recordHolders";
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
  /** The holder, or both players of a head-to-head, in the order they're shown. */
  holders: Holder[] | null;
  value: string | null;
  /** Smaller text after the value, e.g. " vs Aksel". */
  detail?: string;
};

/** The keyboard focus ring from docs/design-principles.md; 44px tall below `lg`. */
const holderLink =
  "inline-flex min-h-11 items-center rounded-sm underline-offset-4 outline-none hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0";

function StatCard({ label, icon: Icon, holders, value, detail }: StatCardProps) {
  const id = `record-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <article aria-labelledby={id} className={cn(tileStyle, "flex min-w-0 flex-col gap-2")}>
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-highlight" aria-hidden="true" />
        <h2 id={id} className="text-sm text-muted-foreground">
          {label}
        </h2>
      </div>
      {holders === null || value === null ? (
        <p className="text-sm text-muted-foreground">No record yet.</p>
      ) : (
        <>
          <p className="break-words">
            <span className="font-stats text-3xl text-foreground">{value}</span>
            {detail ? <span className="text-base text-muted-foreground">{detail}</span> : null}
          </p>
          {/* The links' 44px tap target overlaps the card's padding below lg instead of making the card taller. */}
          <p className="-my-2 flex flex-wrap items-center gap-x-1.5 break-words text-base font-semibold text-foreground lg:my-0">
            {holders.map((holder, index) => (
              <Fragment key={holder.name + index}>
                {/* The spaces read "Ada vs Bo" to screen readers; flex layout drops them visually. */}
                {index > 0 ? <> <span className="font-normal text-muted-foreground">vs</span> </> : null}
                {holder.href ? (
                  <Link href={holder.href} className={holderLink}>
                    {holder.name}
                  </Link>
                ) : (
                  <span>{holder.name}</span>
                )}
              </Fragment>
            ))}
          </p>
        </>
      )}
    </article>
  );
}

function buildCards(stats: GlobalStats, holder: (id: number, name: string) => Holder): StatCardProps[] {
  return [
    {
      label: "Highest ELO",
      icon: Trophy,
      holders: stats.highestEloEver ? [holder(stats.highestEloEver.playerId, stats.highestEloEver.playerName)] : null,
      value: stats.highestEloEver
        ? Math.round(stats.highestEloEver.elo).toString()
        : null,
    },
    {
      label: "Biggest single gain",
      icon: TrendingUp,
      holders: stats.biggestSingleGain ? [holder(stats.biggestSingleGain.playerId, stats.biggestSingleGain.playerName)] : null,
      value: stats.biggestSingleGain ? `+${Math.round(stats.biggestSingleGain.gain)}` : null,
      detail: stats.biggestSingleGain ? ` vs ${stats.biggestSingleGain.opponentName}` : undefined,
    },
    {
      label: "Most lopsided win",
      icon: Zap,
      holders: stats.mostLopsidedWin ? [holder(stats.mostLopsidedWin.winnerId, stats.mostLopsidedWin.winnerName)] : null,
      value: stats.mostLopsidedWin?.score ?? null,
      detail: stats.mostLopsidedWin ? ` vs ${stats.mostLopsidedWin.loserName}` : undefined,
    },
    {
      label: "Longest win streak",
      icon: Flame,
      holders: stats.longestWinStreak ? [holder(stats.longestWinStreak.playerId, stats.longestWinStreak.playerName)] : null,
      value: stats.longestWinStreak ? String(stats.longestWinStreak.count) : null,
      detail: " in a row",
    },
    {
      label: "Most played head-to-head",
      icon: Repeat,
      holders: stats.mostPlayedMatchup
        ? [
            holder(stats.mostPlayedMatchup.playerOneId, stats.mostPlayedMatchup.playerOneName),
            holder(stats.mostPlayedMatchup.playerTwoId, stats.mostPlayedMatchup.playerTwoName),
          ]
        : null,
      value: stats.mostPlayedMatchup ? String(stats.mostPlayedMatchup.count) : null,
      detail: " matches",
    },
    {
      label: "Most active player",
      icon: Activity,
      holders: stats.mostActivePlayer ? [holder(stats.mostActivePlayer.playerId, stats.mostActivePlayer.playerName)] : null,
      value: stats.mostActivePlayer ? String(stats.mostActivePlayer.matchCount) : null,
      detail: " matches",
    },
    {
      label: "Most upsets",
      icon: Swords,
      holders: stats.mostUpsets ? [holder(stats.mostUpsets.playerId, stats.mostUpsets.playerName)] : null,
      value: stats.mostUpsets ? String(stats.mostUpsets.upsetCount) : null,
      detail: stats.mostUpsets?.upsetCount === 1 ? " upset" : " upsets",
    },
  ];
}

export default async function StatsPage({ params }: { params?: PageParams }) {
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const leagueId = (await params)?.league;
  const { playerService, matchService, seasonsService } = await getServices(await pageLeague(params));
  const players = playerService.listPlayers();
  const matches = matchService.listMatches();
  const mmrConfig = seasonsService.getMmrConfig();
  const stats = computeGlobalStats(players, matches, mmrConfig);
  const cards = buildCards(stats, holderFactory(players, typeof leagueId === "string" ? leagueId : null));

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
