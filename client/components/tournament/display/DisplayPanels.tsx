"use client";

import type { ReactNode } from "react";
import { normalizeScores } from "@/lib/tournamentUtils";
import type { TournamentMatch } from "@/lib/types";
import { NB } from "../copy";

export const HEADING = "font-display text-4xl tracking-wide text-foreground";
/** One text size and a shared baseline: the score's mono font sits higher in its box than the names', so centring the boxes misaligns them. */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_6.5rem] items-baseline gap-3 px-5 py-4 text-xl [&>*:last-child]:whitespace-nowrap";

function where(match: TournamentMatch, totalRounds: number) {
  if (match.groupId) return `Gruppe ${match.groupId}`;
  return match.thirdPlace ? NB.thirdPlace[1] : NB.roundShortName(match.round, totalRounds);
}

/** Winner, the score from the winner's side (points for one game, games won for a series), loser. */
function result(match: TournamentMatch, names: Map<number, string>) {
  const games = normalizeScores(match.scores);
  const winnerFirst = match.winnerId === match.playerOneId;
  const [w, l] = winnerFirst ? [0, 1] : [1, 0];
  const score =
    games.length === 1 ? [games[0][w], games[0][l]] : [games.filter((g) => g[w] > g[l]).length, games.filter((g) => g[l] > g[w]).length];
  const name = (id: number | null) => (id === null ? "TBD" : (names.get(id) ?? "Unknown"));
  const [winner, loser] = winnerFirst ? [match.playerOneId, match.playerTwoId] : [match.playerTwoId, match.playerOneId];
  return { winner: name(winner), loser: name(loser), score: `${score[0]}–${score[1]}` };
}

function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className={HEADING}>{title}</h2>
      <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{children}</ol>
    </section>
  );
}

function Name({ name, className = "" }: { name: string; className?: string }) {
  return <span title={name} className={`min-w-0 truncate ${className}`}>{name}</span>;
}

/** The matches to play next ("Neste"), with where in the tournament each one is. */
export function UpNext({ matches, names, totalRounds }: { matches: TournamentMatch[]; names: Map<number, string>; totalRounds: number }) {
  const name = (id: number | null) => (id === null ? "TBD" : (names.get(id) ?? "Unknown"));
  return (
    <Panel id="display-up-next" title="Neste">
      {matches.map((match) => (
        <li key={match.id} className={ROW}>
          <Name name={name(match.playerOneId)} className="text-right" />
          <span className="text-muted-foreground">–</span>
          <Name name={name(match.playerTwoId)} />
          <span className="text-right text-muted-foreground">{where(match, totalRounds)}</span>
        </li>
      ))}
    </Panel>
  );
}

/** The latest results ("Siste"), a new one lit up as it arrives. */
export function Latest({ matches, names, fresh, totalRounds }: { matches: TournamentMatch[]; names: Map<number, string>; fresh: ReadonlySet<string>; totalRounds: number }) {
  return (
    <Panel id="display-latest" title="Siste">
      {matches.map((match) => {
        const { winner, loser, score } = result(match, names);
        const isFresh = fresh.has(match.id);
        return (
          <li
            key={match.id}
            data-fresh={isFresh || undefined}
            className={`${ROW} transition-colors duration-1000 ${isFresh ? "bg-primary/15 animate-in fade-in slide-in-from-top-4 duration-700" : ""}`}
          >
            <Name name={winner} className="text-right font-semibold" />
            <span className="font-stats text-highlight">{score}</span>
            <Name name={loser} className="text-muted-foreground" />
            <span className="text-right text-muted-foreground">{where(match, totalRounds)}</span>
          </li>
        );
      })}
    </Panel>
  );
}

/**
 * How the people watching follow along and record results from their phones. Owner's wording.
 * "row": a band along the bottom of the board, the heading beside the steps and the notes, so it takes the
 * board's width rather than its height. "column": stacked, a panel like the others.
 */
export function FollowAlong({ name, layout }: { name: string; layout: "row" | "column" }) {
  const row = layout === "row";
  return (
    <section aria-labelledby="display-follow" className={row ? "flex items-center gap-14" : "space-y-4"}>
      <h2 id="display-follow" className={`${HEADING} ${row ? "w-[28rem] shrink-0" : ""}`}>Følg med på mobilen</h2>
      <div className={`rounded-xl border border-border bg-card px-5 py-4 text-xl leading-relaxed ${row ? "min-w-0 flex-1 space-y-1" : "space-y-4"}`}>
        <ol className={`list-inside list-decimal ${row ? "flex flex-wrap gap-x-12 gap-y-1" : "space-y-1"}`}>
          <li>Åpne <span className="font-semibold">ponghub.no</span></li>
          <li>Trykk på <span className="font-semibold">Tournaments</span></li>
          <li>Trykk på <span className="font-semibold break-words">{name}</span></li>
        </ol>
        <div className={`text-muted-foreground ${row ? "flex flex-wrap gap-x-2" : "space-y-1"}`}>
          <p>Skal du også føre matcher, må du logge på (Sign in).</p>
          <p>Passordet står på whiteboardet ved bordtennisbordet.</p>
        </div>
      </div>
    </section>
  );
}
