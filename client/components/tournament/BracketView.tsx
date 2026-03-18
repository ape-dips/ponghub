"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth/AuthContext";
import { RecordMatchDialog } from "@/components/tournament/RecordMatchDialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Tournament, TournamentMatch, PlayerIdentity } from "@/lib/types";

// ─── Helpers ────────────────────────────────────────────────────────────────

function getRoundLabel(roundIndex: number, totalRounds: number): string {
  const fromEnd = totalRounds - 1 - roundIndex;
  if (fromEnd === 0) return "Final";
  if (fromEnd === 1) return "Semifinal";
  if (fromEnd === 2) return "Quarterfinal";
  return `Round ${roundIndex + 1}`;
}

function groupByRound(matches: TournamentMatch[]): TournamentMatch[][] {
  if (matches.length === 0) return [];
  const maxRound = Math.max(...matches.map((m) => m.round));
  const rounds: TournamentMatch[][] = [];
  for (let r = 0; r <= maxRound; r++) {
    rounds.push(
      matches.filter((m) => m.round === r).sort((a, b) => a.position - b.position),
    );
  }
  return rounds;
}

/** Normalises scores that may be in the old flat format [p1, p2] or the new nested format [[p1, p2], ...] */
function normalizeScores(scores: unknown): [number, number][] {
  if (!Array.isArray(scores) || scores.length === 0) return [];
  // Old format: first element is a number → [11, 9]
  if (typeof scores[0] === "number") return [[scores[0] as number, scores[1] as number]];
  // New format: [[11, 9], ...]
  return scores as [number, number][];
}

// ─── MatchCard ───────────────────────────────────────────────────────────────

type MatchCardProps = {
  match: TournamentMatch;
  playerMap: Map<number, string>;
  canRecord: boolean;
  onClick: (match: TournamentMatch) => void;
};

function PlayerSlot({
  playerId,
  name,
  isWinner,
  score,
}: {
  playerId: number | null;
  name: string;
  isWinner: boolean;
  score?: number;
}) {
  const isTbd = playerId === null;
  return (
    <div
      className={`flex items-center justify-between px-3 py-1.5 ${
        isWinner ? "bg-zinc-900 text-white rounded" : ""
      }`}
    >
      <span
        className={`text-sm truncate max-w-[110px] ${
          isTbd
            ? "text-zinc-400 italic"
            : isWinner
              ? "font-semibold"
              : "text-zinc-700"
        }`}
      >
        {name}
      </span>
      {score !== undefined && (
        <span
          className={`text-sm font-mono ml-2 shrink-0 ${
            isWinner ? "text-white font-bold" : "text-zinc-500"
          }`}
        >
          {score}
        </span>
      )}
    </div>
  );
}

function MatchCard({ match, playerMap, canRecord, onClick }: MatchCardProps) {
  const format = match.format ?? "bo1";
  const p1Name = match.playerOneId
    ? (playerMap.get(match.playerOneId) ?? "Unknown")
    : "TBD";
  const p2Name = match.playerTwoId
    ? (playerMap.get(match.playerTwoId) ?? "Unknown")
    : "TBD";

  const isCompleted = match.winnerId !== undefined;
  const isClickable =
    !match.isBye &&
    match.playerOneId !== null &&
    match.playerTwoId !== null &&
    canRecord;

  // Compute display scores: raw game score for Bo1, series wins for Bo3/Bo5
  let p1DisplayScore: number | undefined;
  let p2DisplayScore: number | undefined;
  const normalizedScores = normalizeScores(match.scores);
  if (normalizedScores.length > 0) {
    if (format === "bo1") {
      p1DisplayScore = normalizedScores[0]?.[0];
      p2DisplayScore = normalizedScores[0]?.[1];
    } else {
      p1DisplayScore = normalizedScores.filter(([p1, p2]) => p1 > p2).length;
      p2DisplayScore = normalizedScores.filter(([p1, p2]) => p2 > p1).length;
    }
  }

  if (match.isBye) {
    return (
      <div className="w-48 rounded-lg border border-dashed border-zinc-200 bg-zinc-50 px-3 py-2">
        <span className="text-xs font-medium text-zinc-700 truncate block">{p1Name}</span>
        <span className="text-xs text-zinc-400">BYE — auto advanced</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => isClickable && onClick(match)}
      disabled={!isClickable}
      className={`w-48 rounded-lg border bg-white text-left transition-all ${
        isClickable
          ? "border-zinc-300 shadow-sm hover:border-zinc-500 hover:shadow cursor-pointer"
          : "border-zinc-200 cursor-default"
      } ${isCompleted ? "opacity-90" : ""}`}
    >
      <div className="py-1.5 space-y-0.5">
        <PlayerSlot
          playerId={match.playerOneId}
          name={p1Name}
          isWinner={isCompleted && match.winnerId === match.playerOneId}
          score={p1DisplayScore}
        />
        <div className="mx-3 border-t border-zinc-100" />
        <PlayerSlot
          playerId={match.playerTwoId}
          name={p2Name}
          isWinner={isCompleted && match.winnerId === match.playerTwoId}
          score={p2DisplayScore}
        />
      </div>
      {isClickable && (
        <div className="px-3 pb-1.5">
          <span className="text-xs text-zinc-400">
            {isCompleted ? "Click to edit" : "Click to record result"}
          </span>
        </div>
      )}
    </button>
  );
}

// ─── BracketView ─────────────────────────────────────────────────────────────

type BracketViewProps = {
  initialTournament: Tournament;
  players: PlayerIdentity[];
};

export function BracketView({ initialTournament, players }: BracketViewProps) {
  const { status: authStatus } = useAuth();
  const [tournament, setTournament] = useState(initialTournament);
  const [activeMatch, setActiveMatch] = useState<TournamentMatch | null>(null);
  const [showWinnerCard, setShowWinnerCard] = useState(false);

  const canRecord = authStatus === "authenticated";
  const playerMap = new Map(players.map((p) => [p.id, p.name]));

  const rounds = groupByRound(tournament.matches);
  const numRounds = rounds.length;
  const firstRoundCount = rounds[0]?.length ?? 1;
  const ROW_HEIGHT = 120;

  return (
    <div className="overflow-x-auto pb-4">
      {/* Round labels */}
      <div className="flex mb-3" style={{ gap: "24px" }}>
        {rounds.map((_, i) => (
          <div
            key={i}
            className="shrink-0 text-xs font-semibold text-zinc-400 uppercase tracking-wider"
            style={{ width: "192px" }}
          >
            {getRoundLabel(i, numRounds)}
          </div>
        ))}
      </div>

      {/* Bracket grid */}
      <div
        className="relative"
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${numRounds}, 192px)`,
          gridTemplateRows: `repeat(${firstRoundCount}, ${ROW_HEIGHT}px)`,
          gap: `0 24px`,
        }}
      >
        {tournament.matches.map((match) => {
          const rowSpan = Math.pow(2, match.round);
          const rowStart = match.position * rowSpan + 1;

          return (
            <div
              key={match.id}
              style={{
                gridColumn: match.round + 1,
                gridRow: `${rowStart} / span ${rowSpan}`,
              }}
              className="flex items-center"
            >
              <MatchCard
                match={match}
                playerMap={playerMap}
                canRecord={canRecord}
                onClick={setActiveMatch}
              />
            </div>
          );
        })}
      </div>

      {/* Winner banner */}
      {tournament.status === "completed" && tournament.winnerId && (
        <div className="mt-8 flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
          <span className="text-xl">🏆</span>
          <div>
            <p className="text-xs text-zinc-500 font-medium uppercase tracking-wide">Tournament Winner</p>
            <p className="text-base font-bold text-zinc-900">
              {playerMap.get(tournament.winnerId) ?? "Unknown"}
            </p>
          </div>
        </div>
      )}

      {/* Auth hint */}
      {authStatus === "unauthenticated" && tournament.status === "active" && (
        <p className="mt-4 text-sm text-zinc-500">
          Sign in to record match results.
        </p>
      )}

      {activeMatch && (
        <RecordMatchDialog
          tournament={tournament}
          match={activeMatch}
          players={players}
          onClose={() => setActiveMatch(null)}
          onSaved={(updated) => {
            setTournament(updated);
            setActiveMatch(null);
            if (updated.status === "completed") setShowWinnerCard(true);
          }}
        />
      )}

      {showWinnerCard && tournament.winnerId && (
        <Dialog open onOpenChange={(open) => !open && setShowWinnerCard(false)}>
          <DialogContent className="max-w-sm p-0 overflow-hidden">
            <DialogTitle className="sr-only">Tournament Winner</DialogTitle>
            <div className="flex flex-col items-center gap-5 px-8 pt-10 pb-8 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-amber-50 border-2 border-amber-200">
                <span className="text-5xl leading-none">🏆</span>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400 mb-1">
                  Tournament Winner
                </p>
                <p className="text-3xl font-bold text-zinc-900">
                  {playerMap.get(tournament.winnerId) ?? "Unknown"}
                </p>
                <p className="mt-1 text-sm text-zinc-500">{tournament.name}</p>
              </div>
              <Button className="w-full mt-2" onClick={() => setShowWinnerCard(false)}>
                Close
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
