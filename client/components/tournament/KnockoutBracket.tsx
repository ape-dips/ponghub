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
  /** The match for third place, shown under the final without lines to the bracket. */
  thirdPlace?: TournamentMatch;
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
 *
 * Third place sits in the final's column, apart from the tree. From eight
 * players up the final takes only the middle half of its column (its feeders
 * then meet at the cell's top and bottom edges) and third place the bottom
 * quarter, so the board grows no taller. With four players it gets a row of
 * its own under the final.
 */
export function KnockoutBracket({ rounds, names, canRecord, onOpen, champion, slots, thirdPlace }: KnockoutProps) {
  const copy = useTournamentCopy();
  const { roundName } = copy;
  const total = rounds.length;
  const firstRound = rounds[0]?.length ?? 1;
  const compact = !!thirdPlace && firstRound >= 4;
  const finalRow = compact ? `${2 + firstRound / 4} / span ${firstRound / 2}` : null;
  const thirdRow = compact ? `${2 + (3 * firstRound) / 4} / span ${firstRound / 4}` : `${firstRound + 2}`;

  return (
    <div className="h-full overflow-x-auto pb-2">
      <div
        data-testid="bracket"
        className="grid h-full w-max"
        style={{
          gridTemplateColumns: `repeat(${total}, 14rem)`,
          gridTemplateRows: `auto repeat(${firstRound}, 1fr)${thirdPlace && !compact ? " auto" : ""}`,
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
            const halfFinal = compact && r === total - 1;
            return (
              <div
                key={match.id}
                className="relative flex items-center py-1.5"
                style={{ gridColumn: r + 1, gridRow: (halfFinal && finalRow) || `${match.position * span + 2} / span ${span}` }}
              >
                {r > 0 && (
                  <>
                    <span aria-hidden="true" className={`absolute -left-4 w-px ${halfFinal ? "top-0 h-1/2" : "top-1/4 h-1/4"} ${line(!!feeders[0] && isDecided(feeders[0]))}`} />
                    <span aria-hidden="true" className={`absolute -left-4 top-1/2 w-px ${halfFinal ? "h-1/2" : "h-1/4"} ${line(!!feeders[1] && isDecided(feeders[1]))}`} />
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
        {thirdPlace && (
          // The label hangs above the card, in the space under the final, so this cell is no taller than a match and the rows keep their height.
          <div
            data-testid="third-place"
            className={`flex items-center pb-1.5 ${compact ? "pt-1.5" : "pt-8"}`}
            style={{ gridColumn: total, gridRow: thirdRow }}
          >
            <div className="relative w-full">
              <h3 className="absolute bottom-full left-0 pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{copy.thirdPlace[0]}</h3>
              <MatchCard match={thirdPlace} names={names} canRecord={canRecord} onOpen={onOpen} slots={slots[thirdPlace.id]} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
