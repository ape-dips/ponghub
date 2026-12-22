"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { ArrowDown, ArrowUp, Flame } from "lucide-react";
import { FaAward, FaTrophy } from "react-icons/fa6";
import type { MmrConfig } from "@/lib/types";
import { getRatingTier } from "@/lib/ratingTiers";
import { formatPercent } from "@/lib/formatters";
import { rankStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { LeaderboardRowData } from "./types";
import { useLeagueHref } from "@/components/league/useLeague";
import { leagueHref } from "@/lib/leaguePaths";

type LeaderboardRowProps = {
  row: LeaderboardRowData;
  className?: string;
  onHotStreak: boolean;
  seasonWins: number[];
  totalsVisible: boolean;
  mmrConfig?: MmrConfig;
  /** The combined Leaderboard (#333): a League column from `sm`, the league under the name on phones. */
  showLeague?: boolean;
  /** The signed-in user's own row (#312). */
  isYou?: boolean;
  /** The row's id: the first of your rows is the pinned bar's link target (#410). */
  id?: string;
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

/** Links in a row: the keyboard focus ring from docs/design-principles.md (Keyboard). */
const linkFocus = "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Recent results, oldest first: a filled dot for a win, a hollow ring for a loss, so colour isn't the only cue (WCAG 1.4.1). */
function Form({ results }: { results: boolean[] }) {
  if (results.length === 0) return <span className="text-muted-foreground">—</span>;
  const label = `Last ${results.length}, oldest first: ${results.map((win) => (win ? "W" : "L")).join(" ")}`;
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex gap-1">
      {results.map((win, i) => (
        <span key={i} data-result={win ? "win" : "loss"} className={cn("size-2.5 rounded-full", win ? "bg-win" : "border-2 border-loss")} />
      ))}
    </span>
  );
}

const stop = (event: MouseEvent) => event.stopPropagation();

/** "7W 3L" on screen, "7 wins, 3 losses" to a screen reader. */
function Record({ wins, losses }: { wins: number; losses: number }) {
  return (
    <>
      <span aria-hidden="true">
        {wins}W {losses}L
      </span>
      <span className="sr-only">
        {wins} {wins === 1 ? "win" : "wins"}, {losses} {losses === 1 ? "loss" : "losses"}
      </span>
    </>
  );
}

export default function LeaderboardRow({
  row,
  className,
  onHotStreak,
  seasonWins,
  totalsVisible,
  mmrConfig,
  showLeague = false,
  isYou = false,
  id,
}: LeaderboardRowProps) {
  const router = useRouter();
  const toHref = useLeagueHref();
  const insights = `/players/insights?player=${row.id}`;
  // On the combined Leaderboard a player lives in their own league, whatever the URL's.
  const href = row.league ? leagueHref(row.league.id, insights) : toHref(insights);
  const league = showLeague ? row.league : undefined;
  const tier = getRatingTier(row.rating, mmrConfig);
  const delta = row.eloDelta7d;
  const deltaClass = delta > 0 ? "text-win" : delta < 0 ? "text-loss" : "text-muted-foreground";
  const ledger = (sort: string) => `${href}&sort=${sort}`;

  return (
    // The name link is the keyboard and screen-reader path; the row click is a bigger target for touch and mouse.
    <tr
      id={id}
      className={cn(
        "cursor-pointer transition-colors duration-100 focus-within:bg-muted/60 hover:bg-muted/60",
        isYou && "bg-primary/10 focus-within:bg-primary/15 hover:bg-primary/15",
        className,
      )}
      aria-current={isYou ? "true" : undefined}
      onClick={(event) => {
        // A click that ends a text selection (copying a name or a number) stays put.
        if (window.getSelection()?.toString()) return;
        // Ctrl/Cmd/Shift-click opens a new tab, as it would on the name link.
        if (event.ctrlKey || event.metaKey || event.shiftKey) {
          window.open(href, "_blank", "noopener");
          return;
        }
        router.push(href);
      }}
    >
      <td className={cn("h-14 pl-1 pr-2 text-center tabular-nums sm:h-12 sm:px-3", rankStyle.size, rankStyle.text)}>{row.rank}</td>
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
            className={cn("min-w-0 truncate text-base font-semibold text-foreground underline-offset-4 hover:underline focus-visible:underline", linkFocus)}
          >
            {row.name}
          </Link>
          <span className="sr-only">{tier.label} tier</span>
          {isYou ? (
            // Text, not just the tint, says whose row it is (WCAG 1.4.1).
            <span
              title="This is you"
              className="shrink-0 rounded-sm border border-primary px-1.5 font-stats text-xs font-semibold uppercase tracking-widest text-highlight"
            >
              You
            </span>
          ) : null}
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
              <Flame className="size-4" aria-hidden="true" strokeWidth={2.25} />
            </Indicator>
          ) : null}
        </div>
        {league ? (
          // Below lg there is no League column: the league takes the tier's place, first,
          // since it tells apart players with the same name. The record gives way to it.
          <p className="mt-0.5 flex min-w-0 gap-1 text-sm text-muted-foreground lg:hidden">
            <span title={league.name} className="max-w-full shrink-0 truncate">
              {league.name}
            </span>
            <span className="min-w-0 truncate font-stats sm:hidden">
              · <Record wins={row.wins} losses={row.losses} /> · {formatPercent(row.winRate)}
            </span>
          </p>
        ) : (
          // The tier by name where a tooltip can't reach it (touch); from lg the dot's tooltip names it.
          <p className="mt-0.5 text-sm text-muted-foreground lg:hidden">
            <span className="font-stats sm:hidden">
              <Record wins={row.wins} losses={row.losses} /> · {formatPercent(row.winRate)} ·{" "}
            </span>
            {/* Screen readers hear the tier once, after the name. */}
            <span aria-hidden="true">{tier.label}</span>
          </p>
        )}
      </td>
      {league ? (
        <td className="hidden min-w-0 px-3 py-0 lg:table-cell">
          {/* The link fills the cell's height, so a click just above or below the name opens the league, not the player. */}
          <Link
            href={leagueHref(league.id, "/")}
            title={league.name}
            onClick={stop}
            className={cn("flex h-12 min-w-0 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline", linkFocus)}
          >
            <span className="truncate">{league.name}</span>
          </Link>
        </td>
      ) : null}
      <td className="hidden px-3 xl:table-cell">
        <Form results={row.recentForm} />
      </td>
      {totalsVisible ? (
        <>
          <td className="hidden px-3 text-right font-stats xl:table-cell">
            <Link href={ledger("games")} onClick={stop} className={cn("text-muted-foreground underline-offset-4 hover:text-foreground hover:underline", linkFocus)} aria-label={`View ${row.name}'s head-to-head ledger sorted by matches played`}>
              {row.played}
            </Link>
          </td>
          <td className="hidden px-3 text-right font-stats xl:table-cell">
            <Link href={ledger("wins")} onClick={stop} className={cn("text-win underline-offset-4 hover:underline", linkFocus)} aria-label={`View ${row.name}'s head-to-head ledger sorted by wins`}>
              {row.wins}
            </Link>
          </td>
          <td className="hidden px-3 text-right font-stats xl:table-cell">
            <Link href={ledger("losses")} onClick={stop} className={cn("text-loss underline-offset-4 hover:underline", linkFocus)} aria-label={`View ${row.name}'s head-to-head ledger sorted by losses`}>
              {row.losses}
            </Link>
          </td>
        </>
      ) : null}
      <td className="hidden px-3 text-right font-stats text-sm text-muted-foreground sm:table-cell">{formatPercent(row.winRate)}</td>
      <td className={cn("hidden px-3 text-right font-stats text-sm md:table-cell", deltaClass)}>
        {delta === 0 ? "—" : deltaFormatter.format(delta)}
      </td>
      <td className="py-2 pl-2 pr-1 text-right font-stats sm:px-3">
        <span data-name="rating" className="block text-base text-foreground sm:text-lg">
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
