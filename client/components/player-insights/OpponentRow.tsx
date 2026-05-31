"use client";

import type { OpponentInsight } from "@/lib/playerStats";
import { dateFormatter, DEFAULT_LOCALE } from "@/components/player-insights/formatters";

const opponentPercentageFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  style: "percent",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

type OpponentRowProps = {
  record: OpponentInsight;
  direction: "for" | "against";
  showTotals: boolean;
};

export default function OpponentRow({ record, direction, showTotals }: OpponentRowProps) {
  const highlightColor = direction === "against" ? "text-rose-600" : "text-emerald-600";
  const descriptor = direction === "against" ? "Their wins" : "Your wins";
  const recordSummary = direction === "against" ? record.losses : record.wins;
  const rate = direction === "against" ? 1 - record.opponentWinRate : record.opponentWinRate;
  const percentage = opponentPercentageFormatter.format(rate);

  const lastPlayedLabel = record.lastPlayedAt
    ? dateFormatter.format(new Date(record.lastPlayedAt))
    : "Unknown";

  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3">
      <div>
        <p className="text-sm font-semibold text-foreground">{record.opponentName}</p>
        <p className="text-xs text-muted-foreground">Last played {lastPlayedLabel}</p>
      </div>
      <div className="text-right">
        <p className={`text-sm font-semibold ${highlightColor}`}>
          {showTotals
            ? `${recordSummary}-${direction === "against" ? record.wins : record.losses} (${percentage})`
            : percentage}
        </p>
        <p className="text-xs text-muted-foreground">
          {descriptor}
          {showTotals ? ` • ${record.total} matches` : ""}
        </p>
      </div>
    </div>
  );
}
