import type { PlayerInsights } from "@/lib/playerStats";
import type { MmrConfig } from "@/lib/types";
import { getRatingTier } from "@/lib/ratingTiers";
import { formatPercent } from "@/lib/formatters";
import { cn } from "@/lib/utils";

type Side = PlayerInsights | null;

type CompareTableProps = {
  a: Side;
  b: Side;
  headToHead: { aWins: number; bWins: number; total: number };
  mmrConfig?: MmrConfig;
};

type StatRow = {
  label: string;
  value: (side: PlayerInsights) => string;
  /** Higher wins the row; the leader's value is highlighted. */
  score?: (side: PlayerInsights) => number;
  /** A word, not a number: set in the text face. */
  text?: boolean;
};

const numberFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0, useGrouping: false });

/**
 * One row per stat, player A's value left and B's right, so the two read across
 * at any width instead of as two columns of cards.
 */
export default function CompareTable({ a, b, headToHead, mmrConfig }: CompareTableProps) {
  const rows: StatRow[] = [
    { label: "ELO", value: (s) => numberFormatter.format(s.currentRating), score: (s) => s.currentRating },
    { label: "Tier", value: (s) => getRatingTier(s.currentRating, mmrConfig).label, text: true },
    { label: "Win rate", value: (s) => formatPercent(s.winRate), score: (s) => s.winRate },
    { label: "Record", value: (s) => `${s.wins}W ${s.losses}L` },
    {
      label: "Longest streak",
      value: (s) => (s.longestWinStreak.count > 0 ? String(s.longestWinStreak.count) : "—"),
      score: (s) => s.longestWinStreak.count,
    },
  ];

  const cell = (side: Side, row: StatRow, other: Side, align: "left" | "right") => {
    const leads = side && other && row.score ? row.score(side) > row.score(other) : false;
    return (
      <td
        // The name adds who leads, so colour isn't the only cue; the cell text stays the bare value.
        aria-label={leads && side ? `${row.value(side)} (leads)` : undefined}
        className={cn("h-14 text-base sm:h-12", row.text ? "font-sans" : "font-stats", align === "left" ? "pr-2 text-left" : "pl-2 text-right", leads ? "text-highlight" : side ? "text-foreground" : "text-muted-foreground")}
      >
        {side ? row.value(side) : "—"}
      </td>
    );
  };

  const nameHeader = (side: Side, fallback: string, align: "left" | "right") => (
    <th
      scope="col"
      title={side?.player.name}
      className={cn("truncate py-2 text-base font-semibold", align === "left" ? "pr-2 text-left" : "pl-2 text-right", side ? "text-foreground" : "text-muted-foreground")}
    >
      {side?.player.name ?? fallback}
    </th>
  );

  return (
    <table className="w-full table-fixed">
      <thead className="border-b border-border">
        <tr>
          {nameHeader(a, "Player A", "left")}
          <th scope="col" className="w-28 sm:w-40">
            <span className="sr-only">Stat</span>
          </th>
          {nameHeader(b, "Player B", "right")}
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        <tr>
          <td className={cn("h-14 pr-2 text-left font-stats text-base sm:h-12", headToHead.aWins > headToHead.bWins ? "text-highlight" : "text-foreground")}>
            {headToHead.total > 0 ? headToHead.aWins : "—"}
          </td>
          <th scope="row" className="text-center text-sm font-normal text-muted-foreground">
            Head-to-head
          </th>
          <td className={cn("h-14 pl-2 text-right font-stats text-base sm:h-12", headToHead.bWins > headToHead.aWins ? "text-highlight" : "text-foreground")}>
            {headToHead.total > 0 ? headToHead.bWins : "—"}
          </td>
        </tr>
        {rows.map((row) => (
          <tr key={row.label}>
            {cell(a, row, b, "left")}
            <th scope="row" className="text-center text-sm font-normal text-muted-foreground">
              {row.label}
            </th>
            {cell(b, row, a, "right")}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
