"use client";

import { useState } from "react";
import type { TournamentMatch } from "@/lib/types";
import { currentRound, roundName, roundShortName } from "./bracket";
import { useTournamentCopy } from "./copy";
import { MatchCard } from "./MatchCard";
import { Segmented } from "./Segmented";

type KnockoutRoundsProps = {
  rounds: TournamentMatch[][];
  names: Map<number, string>;
  canRecord: boolean;
  onOpen: (match: TournamentMatch) => void;
  champion: Set<string>;
  slots: Record<string, [string | null, string | null]>;
  /** The match for third place, listed under the final. */
  thirdPlace?: TournamentMatch;
};

/** Below md: one round at a time, full-width cards, no sideways scroll (#217). Third place comes with the final. */
export function KnockoutRounds({ rounds, names, canRecord, onOpen, champion, slots, thirdPlace }: KnockoutRoundsProps) {
  const copy = useTournamentCopy();
  const total = rounds.length;
  // Opens on the round being played; the visitor's pick wins from then on.
  const [picked, setPicked] = useState<number | null>(null);
  const shown = Math.min(picked ?? currentRound(rounds), total - 1);

  return (
    <div className="space-y-4">
      {total > 1 && (
        <Segmented
          label="Round"
          value={String(shown)}
          onChange={(v) => setPicked(Number(v))}
          options={rounds.map((_, r) => ({ value: String(r), label: roundShortName(r, total), title: roundName(r, total) }))}
        />
      )}
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{roundName(shown, total)}</h3>
      <ul data-testid="rounds" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rounds[shown]?.map((match) => (
          <li key={match.id}>
            <MatchCard
              match={match}
              names={names}
              canRecord={canRecord}
              onOpen={onOpen}
              highlight={champion.has(match.id)}
              slots={slots[match.id]}
              variant="list"
            />
          </li>
        ))}
      </ul>
      {thirdPlace && shown === total - 1 && (
        <section aria-labelledby="third-place-heading" className="space-y-4 pt-2">
          <h3 id="third-place-heading" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{copy.thirdPlace[0]}</h3>
          <div className="sm:w-[calc(50%-0.375rem)]">
            <MatchCard match={thirdPlace} names={names} canRecord={canRecord} onOpen={onOpen} variant="list" />
          </div>
        </section>
      )}
    </div>
  );
}
