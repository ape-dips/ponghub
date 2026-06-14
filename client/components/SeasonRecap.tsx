"use client";

import { useState } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { SeasonRecap } from "@/lib/seasonRecap";

type SeasonRecapProps = {
  recap: SeasonRecap;
  seasonName: string | null;
  seasonNumber: number;
  title?: string;
};

export default function SeasonRecapBanner({ recap, seasonName, seasonNumber, title }: SeasonRecapProps) {
  const [isOpen, setIsOpen] = useState(false);

  const hasAnyData =
    recap.biggestClimber ||
    recap.biggestFaller ||
    recap.mostActive ||
    recap.biggestUpset;

  if (!hasAnyData) return null;

  const label = title ?? (seasonName ?? `Season ${seasonNumber}`) + " so far";

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <div className="rounded-2xl border border-border bg-card px-4 py-3">
        <CollapsibleTrigger asChild>
          <button
            className="flex w-full items-center justify-between text-sm font-semibold text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Toggle season recap"
          >
            <span>{label}</span>
            <span
              className="text-muted-foreground transition-transform duration-200"
              style={{ display: "inline-block", transform: isOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              aria-hidden="true"
            >
              ▼
            </span>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {recap.biggestClimber && (
              <div className="rounded-xl bg-muted/40 px-3 py-2">
                <dt className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Biggest Climber
                </dt>
                <dd className="mt-1 text-sm text-foreground">
                  <span className="font-semibold">{recap.biggestClimber.name}</span>
                  <span className="ml-2 font-stats text-emerald-500">
                    +{recap.biggestClimber.delta} pts
                  </span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    Rank {recap.biggestClimber.fromRank} → {recap.biggestClimber.toRank}
                  </span>
                </dd>
              </div>
            )}
            {recap.biggestFaller && (
              <div className="rounded-xl bg-muted/40 px-3 py-2">
                <dt className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Biggest Faller
                </dt>
                <dd className="mt-1 text-sm text-foreground">
                  <span className="font-semibold">{recap.biggestFaller.name}</span>
                  <span className="ml-2 font-stats text-rose-500">
                    {recap.biggestFaller.delta} pts
                  </span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    Rank {recap.biggestFaller.fromRank} → {recap.biggestFaller.toRank}
                  </span>
                </dd>
              </div>
            )}
            {recap.mostActive && (
              <div className="rounded-xl bg-muted/40 px-3 py-2">
                <dt className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Most Active
                </dt>
                <dd className="mt-1 text-sm text-foreground">
                  <span className="font-semibold">{recap.mostActive.name}</span>
                  <span className="ml-2 font-stats text-muted-foreground">
                    {recap.mostActive.matchCount} matches
                  </span>
                </dd>
              </div>
            )}
            {recap.biggestUpset && (
              <div className="rounded-xl bg-muted/40 px-3 py-2">
                <dt className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Biggest Upset
                </dt>
                <dd className="mt-1 text-sm text-foreground">
                  <span className="font-semibold">{recap.biggestUpset.winnerName}</span>
                  <span className="text-muted-foreground"> beat </span>
                  <span className="font-semibold">{recap.biggestUpset.loserName}</span>
                  <span className="ml-2 font-stats text-muted-foreground">
                    {recap.biggestUpset.score}
                  </span>
                </dd>
              </div>
            )}
          </dl>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
