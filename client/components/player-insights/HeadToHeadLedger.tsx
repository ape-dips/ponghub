"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { HeadToHeadEntry } from "@/lib/playerStats";
import { formatPercent } from "@/lib/formatters";
import { panelStyle, sectionHeadingStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { useLeagueHref } from "@/components/league/useLeague";

export type HeadToHeadSortKey = "games" | "wins" | "losses" | "winRate";
type Row = HeadToHeadEntry & { winRate: number };
type Direction = "asc" | "desc";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

const valueFor = (row: Row, key: HeadToHeadSortKey) =>
  key === "wins" ? row.wins : key === "losses" ? row.losses : key === "winRate" ? row.winRate : row.total;

export function sortHeadToHead(entries: HeadToHeadEntry[], key: HeadToHeadSortKey, direction: Direction): Row[] {
  return entries
    .filter((entry) => entry.total > 0)
    .map((entry) => ({ ...entry, winRate: entry.wins / entry.total }))
    .sort((a, b) => {
      const diff = valueFor(a, key) - valueFor(b, key);
      if (diff !== 0) return direction === "desc" ? -diff : diff;
      return b.total - a.total || b.wins - a.wins || b.losses - a.losses || collator.compare(a.opponentName, b.opponentName);
    });
}

type HeadToHeadLedgerProps = {
  playerId: number;
  entries: HeadToHeadEntry[];
  initialSort: HeadToHeadSortKey;
  totalsVisible: boolean;
  isLoading: boolean;
};

/** Every opponent the player has met. On phones: opponent, the number, and a link to the full head-to-head. */
export default function HeadToHeadLedger({ playerId, entries, initialSort, totalsVisible, isLoading }: HeadToHeadLedgerProps) {
  const toHref = useLeagueHref();
  const [sort, setSort] = useState<{ key: HeadToHeadSortKey; direction: Direction }>({ key: initialSort, direction: "desc" });
  const rows = useMemo(() => sortHeadToHead(entries, sort.key, sort.direction), [entries, sort]);

  const columns: Array<{ key: HeadToHeadSortKey; label: string }> = totalsVisible
    ? [{ key: "games", label: "Matches" }, { key: "wins", label: "Wins" }, { key: "losses", label: "Losses" }]
    : [{ key: "winRate", label: "Win rate" }];

  const toggle = (key: HeadToHeadSortKey) =>
    setSort((current) =>
      current.key === key ? { key, direction: current.direction === "desc" ? "asc" : "desc" } : { key, direction: "desc" },
    );

  return (
    <section aria-labelledby="head-to-head-ledger" className={cn(panelStyle, "flex min-w-0 flex-col gap-2")}>
      <h2 id="head-to-head-ledger" className={sectionHeadingStyle}>
        Head-to-head
      </h2>
      {isLoading ? <p className="text-sm text-muted-foreground">Refreshing head-to-head stats…</p> : null}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No head-to-head records yet.</p>
      ) : (
        <table className="w-full table-fixed">
          <thead className="border-b border-border">
            <tr className="font-stats text-xs font-medium uppercase tracking-widest text-muted-foreground">
              <th scope="col" className="py-2 pr-2 text-left">Opponent</th>
              {columns.map(({ key, label }) => {
                const active = sort.key === key;
                const order = active ? (sort.direction === "desc" ? "descending" : "ascending") : "none";
                return (
                  <th key={key} scope="col" aria-sort={order} className={cn("px-1 text-right", totalsVisible ? "w-16 sm:w-24" : "w-24")}>
                    <button
                      type="button"
                      onClick={() => toggle(key)}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-1 rounded-sm uppercase tracking-widest outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-8",
                        active ? "text-foreground" : "hover:text-foreground",
                      )}
                    >
                      {label}
                      <span aria-hidden="true">{active ? (sort.direction === "desc" ? "↓" : "↑") : "↕"}</span>
                    </button>
                  </th>
                );
              })}
              <th scope="col" className="w-14 pl-1 text-right">
                <span className="sr-only">Full head-to-head</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.opponentId} className="hover:bg-muted/50">
                <td className="h-14 min-w-0 py-2 pr-2 sm:h-12">
                  <Link
                    href={toHref(`/players/insights?player=${row.opponentId}&sort=${totalsVisible ? sort.key : "winRate"}`)}
                    title={row.opponentName}
                    className="flex min-h-11 items-center rounded-sm text-base font-semibold text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 truncate">{row.opponentName}</span>
                  </Link>
                </td>
                {totalsVisible ? (
                  <>
                    <td className="px-1 text-right font-stats text-foreground">{row.total}</td>
                    <td className="px-1 text-right font-stats text-win">{row.wins}</td>
                    <td className="px-1 text-right font-stats text-loss">{row.losses}</td>
                  </>
                ) : (
                  <td className="px-1 text-right font-stats text-foreground">{formatPercent(row.winRate)}</td>
                )}
                <td className="pl-1 text-right">
                  <Link
                    href={toHref(`/matchup?a=${playerId}&b=${row.opponentId}`)}
                    aria-label={`H2H: full head-to-head with ${row.opponentName}`}
                    className="inline-flex min-h-11 min-w-11 items-center justify-end rounded-sm text-sm font-semibold text-highlight underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring lg:min-h-8"
                  >
                    H2H
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
