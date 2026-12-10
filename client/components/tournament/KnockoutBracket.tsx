"use client";

import type { TournamentMatch } from "@/lib/types";
import { isDecided } from "./bracket";
import { useTournamentCopy } from "./copy";
import { MatchCard } from "./MatchCard";

type KnockoutProps = {
  rounds: TournamentMatch[][];
  names: Map<number, string>;
  canRecord: boolean;
  onOpen: (match: TournamentMatch) => void;
  champion: Set<string>;
  slots: Record<string, [string | null, string | null]>;
};

// Unplayed links in muted-foreground, not border: border is a hairline token, too close to the page to read as a line.
const line = (lit: boolean) => (lit ? "bg-highlight" : "bg-muted-foreground/50");

/**
 * The bracket from md up, in its own horizontal scroll container. Rows are
 * sized by their content (equal `1fr` rows in an auto-height grid), never a
 * fixed pixel height, so a tall card (a long series, larger text) pushes the
 * rows apart instead of overlapping its neighbour. Row gap is 0 and each cell
 * pads itself, so a match's two feeders sit exactly at 25% and 75% of its
 * cell, where the connector lines meet.
 */
export function KnockoutBracket({ rounds, names, canRecord, onOpen, champion, slots }: KnockoutProps) {
  const { roundName } = useTournamentCopy();
  const total = rounds.length;
  const firstRound = rounds[0]?.length ?? 1;

  return (
    <div className="h-full overflow-x-auto pb-2">
      <div
        data-testid="bracket"
        className="grid h-full w-max"
        style={{
          gridTemplateColumns: `repeat(${total}, 14rem)`,
          gridTemplateRows: `auto repeat(${firstRound}, 1fr)`,
          columnGap: "2rem",
        }}
      >
        {rounds.map((round, r) => (
          <h3
            key={`label-${r}`}
            style={{ gridColumn: r + 1, gridRow: 1 }}
            className="pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            {roundName(r, total)}
          </h3>
        ))}
        {rounds.flatMap((round, r) =>
          round.map((match) => {
            const span = 2 ** r;
            const feeders = r > 0 ? rounds[r - 1].slice(match.position * 2, match.position * 2 + 2) : [];
            return (
              <div
                key={match.id}
                className="relative flex items-center py-1.5"
                style={{ gridColumn: r + 1, gridRow: `${match.position * span + 2} / span ${span}` }}
              >
                {r > 0 && (
                  <>
                    <span aria-hidden="true" className={`absolute -left-4 top-1/4 h-1/4 w-px ${line(!!feeders[0] && isDecided(feeders[0]))}`} />
                    <span aria-hidden="true" className={`absolute -left-4 top-1/2 h-1/4 w-px ${line(!!feeders[1] && isDecided(feeders[1]))}`} />
                    <span aria-hidden="true" className={`absolute -left-4 top-1/2 h-px w-4 ${line(feeders.some(isDecided))}`} />
                  </>
                )}
                <MatchCard
                  match={match}
                  names={names}
                  canRecord={canRecord}
                  onOpen={onOpen}
                  highlight={champion.has(match.id)}
                  slots={slots[match.id]}
                />
                {r < total - 1 && (
                  <span aria-hidden="true" className={`absolute -right-4 top-1/2 h-px w-4 ${line(isDecided(match))}`} />
                )}
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
}
