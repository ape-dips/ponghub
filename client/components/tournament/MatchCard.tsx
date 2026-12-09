"use client";

import { normalizeScores } from "@/lib/tournamentUtils";
import type { TournamentMatch } from "@/lib/types";
import { hasPlayers, isDecided } from "./bracket";
import { useTournamentCopy } from "./copy";

type MatchCardProps = {
  match: TournamentMatch;
  names: Map<number, string>;
  /** Signed in: the card opens the record dialog. */
  canRecord: boolean;
  onOpen: (match: TournamentMatch) => void;
  /** On the champion's path to the title. */
  highlight?: boolean;
  /** "bracket": fixed width, denser from md. "list": full width, phone-sized. */
  variant?: "bracket" | "list";
  className?: string;
  /** Group places that will fill empty slots ("A1", "B2"), from knockoutSlotLabels. */
  slots?: [string | null, string | null];
};

type Side = { id: number | null; name: string; won: boolean; series: number | null; games: number[] };

function sides(match: TournamentMatch, names: Map<number, string>, slots?: [string | null, string | null]): [Side, Side] {
  const scores = normalizeScores(match.scores);
  const decided = isDecided(match) && scores.length > 0;
  const bo1 = (match.format ?? "bo1") === "bo1" && scores.length === 1;
  const side = (id: number | null, i: 0 | 1): Side => {
    const games = scores.map((g) => g[i]);
    return {
      id,
      name: id === null ? (slots?.[i] ?? "TBD") : (names.get(id) ?? "Unknown"),
      won: isDecided(match) && match.winnerId === id,
      // Best of 1 shows the points; a series shows games won, the points beside it.
      series: !decided ? null : bo1 ? games[0] : scores.filter((g) => g[i] > g[1 - i]).length,
      games: decided && !bo1 ? games : [],
    };
  };
  return [side(match.playerOneId, 0), side(match.playerTwoId, 1)];
}

function SideRow({ side, list }: { side: Side; list: boolean }) {
  const tbd = side.id === null;
  return (
    <div className={`relative flex items-center gap-2 pl-3 pr-3 ${list ? "min-h-11" : "min-h-11 md:min-h-9"}`}>
      {side.won && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-1 rounded-r bg-primary" />}
      <span
        title={tbd ? undefined : side.name}
        className={`min-w-0 flex-1 truncate ${list ? "text-base" : "text-base md:text-sm"} ${
          tbd ? "italic text-muted-foreground" : side.won ? "font-semibold text-foreground" : "text-muted-foreground"
        }`}
      >
        {side.name}
      </span>
      {side.games.length > 0 && (
        <span className="flex shrink-0 gap-1.5 font-stats text-xs text-muted-foreground">
          {side.games.map((g, i) => (
            <span key={i} data-game className="w-4 text-right">{g}</span>
          ))}
        </span>
      )}
      {side.series !== null && (
        <span data-series className={`w-6 shrink-0 text-right font-stats text-base ${side.won ? "text-highlight" : "text-muted-foreground"}`}>
          {side.series}
        </span>
      )}
    </div>
  );
}

/** One match: both players, the result, and (signed in) the way to record it. */
export function MatchCard({ match, names, canRecord, onOpen, highlight = false, variant = "bracket", className = "", slots }: MatchCardProps) {
  const { bye } = useTournamentCopy();
  const list = variant === "list";
  const width = list ? "w-full" : "w-full md:w-56";
  const [one, two] = sides(match, names, slots);

  if (match.isBye) {
    const player = one.id !== null ? one : two;
    return (
      <div
        data-match-id={match.id}
        className={`${width} flex min-h-11 items-center justify-between gap-2 rounded-lg border border-dashed border-border px-3 py-2 ${className}`}
      >
        <span title={player.id === null ? undefined : player.name} className={`min-w-0 truncate text-sm ${player.id === null ? "italic text-muted-foreground" : "text-foreground"}`}>
          {player.name}
        </span>
        <span className="shrink-0 text-xs uppercase tracking-wide text-muted-foreground">{bye}</span>
      </div>
    );
  }

  const playable = canRecord && hasPlayers(match);
  const decided = isDecided(match);
  const body = (
    <>
      <div className="py-1">
        <SideRow side={one} list={list} />
        <div className="mx-3 border-t border-border" />
        <SideRow side={two} list={list} />
      </div>
      {playable && (
        <div className={`border-t border-border px-3 py-1.5 text-xs ${decided ? "text-muted-foreground" : "font-medium text-highlight"}`}>
          {decided ? "Edit result" : "Record match"}
        </div>
      )}
    </>
  );
  const frame = `${width} block overflow-hidden rounded-lg border bg-card text-left ${
    highlight ? "border-primary" : "border-border"
  } ${className}`;

  if (!playable) {
    return (
      <div data-match-id={match.id} className={frame}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      data-match-id={match.id}
      onClick={() => onOpen(match)}
      className={`${frame} transition-colors hover:border-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
    >
      {body}
    </button>
  );
}
