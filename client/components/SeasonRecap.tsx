"use client";

import type { ReactNode } from "react";
import CollapsiblePanel from "@/components/CollapsiblePanel";
import type { SeasonRecap } from "@/lib/seasonRecap";

type SeasonRecapProps = {
  recap: SeasonRecap;
  seasonName: string | null;
  seasonNumber: number;
  title?: string;
};

function RecapItem({ label, name, value }: { label: string; name: ReactNode; value: ReactNode }) {
  return (
    <div className="flex min-h-14 flex-col justify-center py-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-base font-semibold text-foreground">{name}</span>
        <span className="shrink-0 text-right font-stats text-sm">{value}</span>
      </dd>
    </div>
  );
}

export default function SeasonRecapBanner({ recap, seasonName, seasonNumber, title }: SeasonRecapProps) {
  const { biggestClimber, biggestFaller, mostActive, biggestUpset } = recap;
  if (!biggestClimber && !biggestFaller && !mostActive && !biggestUpset) return null;

  const label = title ?? (seasonName ?? `Season ${seasonNumber}`) + " so far";
  const rankMove = (from: number | null, to: number) => (
    <span className="text-muted-foreground"> · {from === null ? `new → #${to}` : `#${from} → #${to}`}</span>
  );

  return (
    <CollapsiblePanel title={label} defaultOpen>
      <dl className="divide-y divide-border border-t border-border">
        {biggestClimber && (
          <RecapItem
            label="Biggest climber"
            name={biggestClimber.name}
            value={
              <>
                <span className="text-win">+{biggestClimber.delta}</span>
                {rankMove(biggestClimber.fromRank, biggestClimber.toRank)}
              </>
            }
          />
        )}
        {biggestFaller && (
          <RecapItem
            label="Biggest faller"
            name={biggestFaller.name}
            value={
              <>
                <span className="text-loss">{biggestFaller.delta}</span>
                {rankMove(biggestFaller.fromRank, biggestFaller.toRank)}
              </>
            }
          />
        )}
        {mostActive && (
          <RecapItem
            label="Most active"
            name={mostActive.name}
            value={
              <span className="text-muted-foreground">
                <span className="font-stats">{mostActive.matchCount}</span>{" "}
                <span className="font-sans">{mostActive.matchCount === 1 ? "match" : "matches"}</span>
              </span>
            }
          />
        )}
        {biggestUpset && (
          <RecapItem
            label="Biggest upset"
            name={
              <>
                {biggestUpset.winnerName}
                <span className="font-normal text-muted-foreground"> beat </span>
                {biggestUpset.loserName}
              </>
            }
            value={<span className="text-muted-foreground">{biggestUpset.score}</span>}
          />
        )}
      </dl>
    </CollapsiblePanel>
  );
}
