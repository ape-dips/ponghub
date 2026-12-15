"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { INITIAL_RATING } from "@/lib/elo";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { getRatingTier } from "@/lib/ratingTiers";
import type { MatchPreview, MmrConfig } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { Ratings } from "./useMatchData";
import { useLeagueHref } from "@/components/league/useLeague";

const MATCH_TOTALS_VISIBLE = isFeatureEnabled("leaderboardMatchTotals");
const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 0 });

type MatchPreviewPanelProps = {
  hasPair: boolean;
  preview: MatchPreview | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  ratings: Ratings;
  mmrConfig?: MmrConfig;
  /** True when `playerId` lost the last three meetings with `opponentId`. */
  isNemesisOf: (playerId: number, opponentId: number) => boolean;
};

function Row({ label, left, right }: { label: string; left: ReactNode; right: ReactNode }) {
  return (
    <tr>
      <td className="py-1.5 text-center font-stats text-base text-foreground">{left}</td>
      <th scope="row" className="py-1.5 text-center text-xs font-normal text-muted-foreground">
        {label}
      </th>
      <td className="py-1.5 text-center font-stats text-base text-foreground">{right}</td>
    </tr>
  );
}

function seasonValue(stats: MatchPreview["playerOne"]["currentSeason"]) {
  if (MATCH_TOTALS_VISIBLE) return `${stats.wins}-${stats.losses}`;
  const total = stats.wins + stats.losses;
  return total > 0 ? percent.format(stats.wins / total) : "–";
}

/**
 * The two players side by side: ELO, season form and head-to-head, one row
 * each, with the label in the middle so every number sits under its player.
 */
export default function MatchPreviewPanel(props: MatchPreviewPanelProps) {
  const toHref = useLeagueHref();
  const { hasPair, preview, isLoading, error, onRetry, ratings, mmrConfig, isNemesisOf } = props;

  let body: ReactNode;
  if (!hasPair) {
    body = <p className="text-sm text-muted-foreground">Pick two players to compare them.</p>;
  } else if (error) {
    body = (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-warning">{error}</p>
        <Button type="button" variant="outline" className="h-11 lg:h-9" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  } else if (isLoading || !preview) {
    body = <p className="text-sm text-muted-foreground">Loading head-to-head stats…</p>;
  } else {
    const { playerOne: one, playerTwo: two, headToHead: h2h } = preview;
    const elo = (id: number) => {
      const rating = Math.round(ratings[id] ?? mmrConfig?.initialRating ?? INITIAL_RATING);
      const tier = getRatingTier(rating, mmrConfig);
      return (
        <span className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 shrink-0 rounded-full", tier.dotClassName)} title={tier.label} />
          <span className="sr-only">{tier.label}, </span>
          {rating}
        </span>
      );
    };
    const nemesis = (id: number, opponentId: number) =>
      isNemesisOf(opponentId, id) ? (
        <span className="ml-1.5 rounded-full bg-loss/15 px-1.5 py-0.5 align-middle font-sans text-xs font-semibold text-loss">
          Nemesis
        </span>
      ) : null;
    const h2hValue = (wins: number | undefined, rate: number) =>
      MATCH_TOTALS_VISIBLE ? String(wins ?? 0) : h2h.totalMatches === 0 ? "–" : percent.format(rate);

    body = (
      <div data-name="preview-details">
        <table className="w-full table-fixed">
          <caption className="sr-only">
            {one.name} and {two.name} compared
          </caption>
          <colgroup>
            <col className="w-[38%]" />
            <col />
            <col className="w-[38%]" />
          </colgroup>
          <thead className="sr-only">
            <tr>
              <th scope="col">{one.name}</th>
              <th scope="col">Stat</th>
              <th scope="col">{two.name}</th>
            </tr>
          </thead>
          <tbody>
            <Row label="ELO" left={elo(one.id)} right={elo(two.id)} />
            <Row
              label={MATCH_TOTALS_VISIBLE ? "Record" : "Win rate"}
              left={seasonValue(one.currentSeason)}
              right={seasonValue(two.currentSeason)}
            />
            <Row
              label="Head-to-head"
              left={<>{h2hValue(h2h.playerOneWins, h2h.playerOneWinRate)}{nemesis(one.id, two.id)}</>}
              right={<>{h2hValue(h2h.playerTwoWins, h2h.playerTwoWinRate)}{nemesis(two.id, one.id)}</>}
            />
          </tbody>
        </table>
        <div className="flex justify-end">
          <Link
            href={toHref(`/matchup?a=${one.id}&b=${two.id}`)}
            className="inline-flex min-h-11 items-center text-sm text-highlight underline-offset-4 hover:underline lg:min-h-9"
          >
            Full head-to-head
          </Link>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Match preview" className="border-y border-border py-3" data-name="preview-section">
      {body}
    </section>
  );
}
