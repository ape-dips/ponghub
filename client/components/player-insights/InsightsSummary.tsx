"use client";

import type { PlayerInsights } from "@/lib/playerStats";
import type { RatingTier } from "@/lib/ratingTiers";
import { formatPercent, formatRecord } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import InsightStat from "./InsightStat";
import { describeStreak, numberFormatter } from "./formatters";

type InsightsSummaryProps = {
  insights: PlayerInsights;
  ratingTier: RatingTier;
  totalsVisible: boolean;
};

const n = (value: number) => numberFormatter.format(value);

/** The headline numbers for one player: two tiles a row on phones, one row on desktop. */
export default function InsightsSummary({ insights, ratingTier, totalsVisible }: InsightsSummaryProps) {
  const streak = insights.longestWinStreak;
  const recent = insights.recentPerformance;
  const nemesis = insights.dominators?.[0];
  const victim = insights.victims?.[0];
  // Both rows share the desktop columns, so a lone nemesis or victim tile lines up with the tiles above.
  const desktopColumns = totalsVisible ? "lg:grid-cols-4" : "lg:grid-cols-3";

  return (
    <section aria-labelledby="insights-summary" className="flex flex-col gap-3">
      <h2 id="insights-summary" className="sr-only">
        Summary
      </h2>
      <div className={cn("grid grid-cols-2 gap-3", desktopColumns)}>
        <InsightStat
          label="Current ELO"
          value={
            <span className="inline-flex items-center gap-2">
              {n(insights.currentRating)}
              <span
                aria-hidden="true"
                title={`${ratingTier.label} tier`}
                className={cn("size-2.5 rounded-full", ratingTier.dotClassName)}
              />
            </span>
          }
          helper={`${ratingTier.label} · best ${n(insights.bestRating)} · worst ${n(insights.worstRating)}`}
          className="col-span-2 lg:col-span-1"
        />
        <InsightStat
          label="Win rate"
          value={formatPercent(insights.winRate)}
          helper={recent.matches > 0 ? `Last 7 days: ${formatRecord(recent.wins, recent.losses)}` : "No matches in the last 7 days"}
        />
        {totalsVisible ? (
          <InsightStat
            label="Match record"
            value={formatRecord(insights.wins, insights.losses)}
            helper={`${n(insights.totalMatches)} matches · ${n(insights.uniqueOpponents)} ${insights.uniqueOpponents === 1 ? "opponent" : "opponents"}`}
          />
        ) : null}
        <InsightStat
          label="Longest streak"
          value={streak.count > 0 ? n(streak.count) : "—"}
          helper={describeStreak(streak.count, streak.start, streak.end)}
          tone={streak.count > 0 ? undefined : "text-muted-foreground"}
        />
      </div>
      {nemesis || victim ? (
        <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", desktopColumns)}>
          {nemesis ? (
            <InsightStat
              label="Nemesis"
              value={<span className="font-sans text-lg font-semibold">{nemesis.opponentName}</span>}
              helper={`Won ${nemesis.wins}, lost ${nemesis.losses}`}
            />
          ) : null}
          {victim ? (
            <InsightStat
              label="Favourite victim"
              value={<span className="font-sans text-lg font-semibold">{victim.opponentName}</span>}
              helper={`Won ${victim.wins}, lost ${victim.losses}`}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
