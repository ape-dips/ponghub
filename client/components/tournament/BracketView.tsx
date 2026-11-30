"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trophy } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { RecordMatchDialog } from "@/components/tournament/RecordMatchDialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Tournament, TournamentMatch, PlayerIdentity } from "@/lib/types";
import { normalizeScores } from "@/lib/tournamentUtils";
import { API_BASE_URL } from "@/lib/config";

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
  scores,
}: {
  playerId: number | null;
  name: string;
  isWinner: boolean;
  scores?: number[];
}) {
  const isTbd = playerId === null;
  return (
    <div
      className={`flex items-center justify-between px-3 py-1.5 ${
        isWinner ? "bg-card/80 rounded" : ""
      }`}
    >
      <span
        className={`text-sm truncate max-w-[6.875rem] ${
          isTbd
            ? "text-muted-foreground italic"
            : isWinner
              ? "font-semibold text-foreground"
              : "text-muted-foreground"
        }`}
      >
        {name}
      </span>
      {scores && scores.length > 0 && (
        <span
          className={`text-sm font-stats tabular-nums ml-2 shrink-0 flex gap-1.5 ${
            isWinner ? "text-highlight font-bold" : "text-muted-foreground"
          }`}
        >
          {scores.map((s, i) => (
            <span key={i}>{s}</span>
          ))}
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

  // Compute display scores: raw game scores per set for each player
  let p1DisplayScores: number[] | undefined;
  let p2DisplayScores: number[] | undefined;
  const normalizedScores = normalizeScores(match.scores);
  if (normalizedScores.length > 0 && match.winnerId !== undefined) {
    if (format === "bo1") {
      p1DisplayScores = [normalizedScores[0]?.[0] ?? 0];
      p2DisplayScores = [normalizedScores[0]?.[1] ?? 0];
    } else {
      p1DisplayScores = normalizedScores.map(([p1]) => p1);
      p2DisplayScores = normalizedScores.map(([, p2]) => p2);
    }
  }

  if (match.isBye) {
    return (
      <div data-match-id={match.id} className="w-48 rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2">
        <span className="text-xs font-medium text-muted-foreground truncate block">{p1Name}</span>
        <span className="text-xs text-muted-foreground">BYE — auto advanced</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      data-match-id={match.id}
      onClick={() => isClickable && onClick(match)}
      disabled={!isClickable}
      className={`w-48 rounded-lg border bg-card text-left transition-all ${
        isClickable
          ? "border-border shadow-sm hover:border-muted-foreground hover:shadow cursor-pointer"
          : "border-border cursor-default"
      } ${isCompleted ? "opacity-90" : ""}`}
    >
      <div className="py-1.5 space-y-0.5">
        <PlayerSlot
          playerId={match.playerOneId}
          name={p1Name}
          isWinner={isCompleted && match.winnerId === match.playerOneId}
          scores={p1DisplayScores}
        />
        <div className="mx-3 border-t border-border" />
        <PlayerSlot
          playerId={match.playerTwoId}
          name={p2Name}
          isWinner={isCompleted && match.winnerId === match.playerTwoId}
          scores={p2DisplayScores}
        />
      </div>
      {isClickable && (
        <div className="px-3 pb-1.5">
          <span className="text-xs text-muted-foreground">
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
  const { status: authStatus, token } = useAuth();
  const router = useRouter();
  const [tournament, setTournament] = useState(initialTournament);
  const [activeMatch, setActiveMatch] = useState<TournamentMatch | null>(null);
  const [showWinnerCard, setShowWinnerCard] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const canRecord = authStatus === "authenticated";

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/tournaments/${tournament.id}`, {
        method: "DELETE",
        headers: { ...(token ? { "X-Ponghub-Token": token } : {}) },
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not delete tournament");
      }
      toast.success("Tournament deleted");
      router.push("/tournament");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete tournament");
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };
  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const rounds = useMemo(() => groupByRound(tournament.matches), [tournament.matches]);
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
            className="shrink-0 text-xs font-semibold text-muted-foreground uppercase tracking-wider"
            style={{ width: "192px" }}
          >
            {getRoundLabel(i, numRounds)}
          </div>
        ))}
      </div>

      {/* Bracket grid */}
      <div
        data-testid="bracket"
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
        <div className="mt-8 flex items-center gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3">
          <Trophy className="size-5 text-highlight" aria-hidden="true" />
          <div>
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Tournament Winner</p>
            <p className="text-base font-bold text-foreground">{playerMap.get(tournament.winnerId) ?? "Unknown"}</p>
          </div>
        </div>
      )}

      {/* Auth hint */}
      {authStatus === "unauthenticated" && tournament.status === "active" && (
        <p className="mt-4 text-sm text-muted-foreground">
          Sign in to record match results.
        </p>
      )}

      {/* Delete button */}
      {canRecord && (
        <div className="mt-6 flex justify-end">
          <Button
            variant="ghost"
            className="text-destructive hover:text-destructive hover:bg-destructive/10"
            onClick={() => setShowDeleteConfirm(true)}
          >
            Delete tournament
          </Button>
        </div>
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

      {showDeleteConfirm && (
        <Dialog open onOpenChange={(open) => !open && !isDeleting && setShowDeleteConfirm(false)}>
          <DialogContent className="max-w-sm">
            <DialogTitle>Delete tournament?</DialogTitle>
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-muted-foreground">{tournament.name}</span> will be permanently deleted. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2 mt-2">
              <Button
                variant="ghost"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleDelete}
                disabled={isDeleting}
              >
                {isDeleting ? "Deleting…" : "Delete"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {showWinnerCard && tournament.winnerId && (
        <Dialog open onOpenChange={(open) => !open && setShowWinnerCard(false)}>
          <DialogContent className="max-w-sm p-0 overflow-hidden">
            <DialogTitle className="sr-only">Tournament Winner</DialogTitle>
            <div className="flex flex-col items-center gap-5 px-8 pt-10 pb-8 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-rank-2/20 border-2 border-rank-2/40">
                <Trophy className="size-10 text-highlight" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-1">
                  Tournament Winner
                </p>
                <p className="text-3xl font-bold text-foreground">
                  {playerMap.get(tournament.winnerId) ?? "Unknown"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{tournament.name}</p>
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
