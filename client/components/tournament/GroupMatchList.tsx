"use client";

import { normalizeScores } from "@/lib/tournamentUtils";
import type { TournamentMatch } from "@/lib/types";
import { hasPlayers, isDecided } from "./bracket";

type GroupMatchListProps = {
  label: string;
  matches: TournamentMatch[];
  names: Map<number, string>;
  /** Signed in: a row opens the record dialog. */
  canRecord: boolean;
  onOpen: (match: TournamentMatch) => void;
};

/** "11–7" for a single match, games won ("2–1") for a series, null while open. */
function result(match: TournamentMatch): string | null {
  const scores = normalizeScores(match.scores);
  if (!isDecided(match) || scores.length === 0) return null;
  if (scores.length === 1) return `${scores[0][0]}–${scores[0][1]}`;
  const won = (i: 0 | 1) => scores.filter((g) => g[i] > g[1 - i]).length;
  return `${won(0)}–${won(1)}`;
}

function Row({ match, names }: { match: TournamentMatch; names: Map<number, string> }) {
  const score = result(match);
  const side = (id: number | null, align: string) => {
    const name = id === null ? "TBD" : (names.get(id) ?? "Unknown");
    const won = score !== null && match.winnerId === id;
    return (
      <span title={name} className={`min-w-0 truncate ${align} ${won ? "font-semibold text-foreground" : score ? "text-muted-foreground" : "text-foreground"}`}>
        {name}
      </span>
    );
  };
  return (
    <>
      {side(match.playerOneId, "text-right")}
      <span className={`w-14 text-center font-stats tabular-nums ${score ? "text-highlight" : "text-xs text-muted-foreground"}`}>{score ?? "v"}</span>
      {side(match.playerTwoId, "text-left")}
    </>
  );
}

/** A group's matches, one line each: the result between the names, the winner in bold. */
export function GroupMatchList({ label, matches, names, canRecord, onOpen }: GroupMatchListProps) {
  const row = "grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 text-base lg:min-h-10 lg:text-sm";
  return (
    <ul aria-label={label} className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
      {matches.map((match) => (
        <li key={match.id}>
          {canRecord && hasPlayers(match) ? (
            <button
              type="button"
              data-match-id={match.id}
              onClick={() => onOpen(match)}
              className={`${row} transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
            >
              <Row match={match} names={names} />
            </button>
          ) : (
            <div data-match-id={match.id} className={row}>
              <Row match={match} names={names} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
