"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { FaAward, FaFireFlameSimple, FaTrophy } from "react-icons/fa6";
import type { MmrConfig } from "@/lib/types";
import { getRatingTier } from "@/lib/ratingTiers";
import { formatPercent } from "@/lib/formatters";
import { rankStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { LeaderboardRowData } from "./types";
import { useGroupHref } from "@/components/group/useGroup";

type LeaderboardRowProps = {
  row: LeaderboardRowData;
  rank: number;
  onHotStreak: boolean;
  seasonWins: number[];
  totalsVisible: boolean;
  mmrConfig?: MmrConfig;
};

const deltaFormatter = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });

/** A small icon with a tooltip for pointer users and a label for screen readers. */
function Indicator({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center", className)} title={label}>
      {children}
      <span className="sr-only">{label}</span>
    </span>
  );
}

function Form({ results }: { results: boolean[] }) {
  if (results.length === 0) return <span className="text-muted-foreground">—</span>;
  const label = `Last ${results.length}: ${results.map((win) => (win ? "W" : "L")).join(" ")}`;
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex gap-1">
      {results.map((win, i) => (
        <span key={i} className={cn("size-2 rounded-full", win ? "bg-win" : "bg-loss/70")} />
      ))}
    </span>
  );
}

const stop = (event: MouseEvent) => event.stopPropagation();

export default function LeaderboardRow({
  row,
  rank,
  onHotStreak,
  seasonWins,
  totalsVisible,
  mmrConfig,
}: LeaderboardRowProps) {
  const router = useRouter();
  const toHref = useGroupHref();
  const href = toHref(`/players/insights?player=${row.id}`);
  const tier = getRatingTier(row.rating, mmrConfig);
  const delta = row.eloDelta7d;
  const deltaClass = delta > 0 ? "text-win" : delta < 0 ? "text-loss" : "text-muted-foreground";
  const ledger = (sort: string) => `${href}&sort=${sort}`;

  return (
    // The name link is the keyboard and screen-reader path; the row click is a bigger target for touch and mouse.
    <tr
      className="cursor-pointer transition-colors duration-100 hover:bg-muted/60"
      onClick={() => router.push(href)}
    >
      <td className={cn("h-14 pl-1 pr-2 text-center tabular-nums sm:h-12 sm:px-3", rankStyle.size, rankStyle.text)}>{rank}</td>
      <td className="min-w-0 py-2 pr-2 sm:px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn("size-2.5 shrink-0 rounded-full", tier.dotClassName)}
            title={`${tier.label} tier`}
            aria-hidden="true"
          />
          <Link
            href={href}
            title={row.name}
            onClick={stop}
            className="min-w-0 truncate text-base font-semibold text-foreground underline-offset-4 hover:underline focus-visible:underline"
          >
            {row.name}
          </Link>
          <span className="sr-only">{tier.label} tier</span>
          {seasonWins.map((seasonId) => (
            <Indicator key={seasonId} label={`Season ${seasonId} winner`} className="text-highlight">
              <FaAward className="size-4" aria-hidden="true" />
            </Indicator>
          ))}
          {row.tournamentWinner ? (
            <Indicator label="Tournament winner" className="text-highlight">
              <FaTrophy className="size-4" aria-hidden="true" />
            </Indicator>
          ) : null}
          {onHotStreak ? (
            <Indicator label={`${row.currentWinStreak} wins in a row`} className="text-streak">
              <FaFireFlameSimple className="size-4" aria-hidden="true" />
            </Indicator>
          ) : null}
        </div>
        <p className="mt-0.5 font-stats text-sm text-muted-foreground sm:hidden">
          {row.wins}W {row.losses}L · {formatPercent(row.winRate)}
        </p>
      </td>
      <td className="hidden px-3 lg:table-cell">
        <Form results={row.recentForm} />
      </td>
      {totalsVisible ? (
        <>
          <td className="hidden px-3 text-right font-stats lg:table-cell">
            <Link href={ledger("games")} onClick={stop} className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" aria-label={`View ${row.name}'s head-to-head ledger sorted by matches played`}>
              {row.played}
            </Link>
          </td>
          <td className="hidden px-3 text-right font-stats lg:table-cell">
            <Link href={ledger("wins")} onClick={stop} className="text-win underline-offset-4 hover:underline" aria-label={`View ${row.name}'s head-to-head ledger sorted by wins`}>
              {row.wins}
            </Link>
          </td>
          <td className="hidden px-3 text-right font-stats lg:table-cell">
            <Link href={ledger("losses")} onClick={stop} className="text-loss underline-offset-4 hover:underline" aria-label={`View ${row.name}'s head-to-head ledger sorted by losses`}>
              {row.losses}
            </Link>
          </td>
        </>
      ) : null}
      <td className="hidden px-3 text-right font-stats sm:table-cell">{formatPercent(row.winRate)}</td>
      <td className={cn("hidden px-3 text-right font-stats md:table-cell", deltaClass)}>
        {delta === 0 ? "—" : deltaFormatter.format(delta)}
      </td>
      <td className="py-2 pl-2 pr-1 text-right font-stats sm:px-3">
        <span data-name="rating" className="block text-base text-foreground">
          {Math.round(row.rating)}
        </span>
        {delta !== 0 ? (
          <span className={cn("mt-0.5 inline-flex items-center gap-0.5 text-xs md:hidden", deltaClass)}>
            {delta > 0 ? <ArrowUp className="size-3" aria-hidden="true" /> : <ArrowDown className="size-3" aria-hidden="true" />}
            <span className="sr-only">{delta > 0 ? "Up" : "Down"} </span>
            {Math.abs(delta)}
            <span className="sr-only"> ELO in 7 days</span>
          </span>
        ) : null}
      </td>
    </tr>
  );
}
