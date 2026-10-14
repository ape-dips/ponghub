"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/auth/AuthContext";
import { API_BASE_URL } from "@/lib/config";
import { calculateEloRatings } from "@/lib/elo";
import { normalizeScores } from "@/lib/tournamentUtils";
import type { Match, Player, Season, Tournament, TournamentMatch, PlayerIdentity } from "@/lib/types";

type RatingChange = { name: string; delta: number };
type GameScore = { p1: number; p2: number };

type RecordMatchDialogProps = {
  tournament: Tournament;
  match: TournamentMatch;
  players: PlayerIdentity[];
  onClose: () => void;
  onSaved: (updated: Tournament) => void;
};

export function RecordMatchDialog({
  tournament,
  match,
  players,
  onClose,
  onSaved,
}: RecordMatchDialogProps) {
  const { token } = useAuth();
  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);

  const p1Name = match.playerOneId ? (playerMap.get(match.playerOneId) ?? "Player 1") : "TBD";
  const p2Name = match.playerTwoId ? (playerMap.get(match.playerTwoId) ?? "Player 2") : "TBD";

  const isEditing = match.winnerId !== undefined;

  const [format, setFormat] = useState<"bo1" | "bo3" | "bo5">(match.format ?? "bo1");
  const bestOf = format === "bo5" ? 5 : format === "bo3" ? 3 : 1;
  const winsNeeded = Math.ceil(bestOf / 2);

  const initGames = (): GameScore[] => {
    const normalized = normalizeScores(match.scores);
    if (normalized.length > 0) {
      return normalized.map(([p1, p2]) => ({ p1, p2 }));
    }
    return [bestOf === 1 ? { p1: 11, p2: 9 } : { p1: 0, p2: 0 }];
  };

  const [games, setGames] = useState<GameScore[]>(initGames);

  const handleFormatChange = (f: "bo1" | "bo3" | "bo5") => {
    setFormat(f);
    setGames([f === "bo1" ? { p1: 11, p2: 9 } : { p1: 0, p2: 0 }]);
  };
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedTournament, setSavedTournament] = useState<Tournament | null>(null);
  const [ratingChanges, setRatingChanges] = useState<RatingChange[] | null>(null);

  const inputRefs = useRef<(HTMLInputElement | null)[][]>([]);

  // Series state (memoized — derived from games + winsNeeded)
  const { p1Wins, p2Wins, seriesWinnerId, isValid, winnerName } = useMemo(() => {
    const completed = games.filter((g) => g.p1 !== g.p2);
    const p1Wins = completed.filter((g) => g.p1 > g.p2).length;
    const p2Wins = completed.filter((g) => g.p2 > g.p1).length;
    const seriesWinnerId =
      p1Wins >= winsNeeded ? match.playerOneId :
      p2Wins >= winsNeeded ? match.playerTwoId : null;
    const isValid = seriesWinnerId !== null;
    const winnerName = isValid && seriesWinnerId ? playerMap.get(seriesWinnerId) : null;
    return { p1Wins, p2Wins, seriesWinnerId, isValid, winnerName };
  }, [games, winsNeeded, match.playerOneId, match.playerTwoId, playerMap]);

  // Scores only change here, so this is also where the next game row is added
  // once the last game has a result and the series isn't decided yet.
  const updateGame = (index: number, field: "p1" | "p2", value: number) => {
    setGames((prev) => {
      const next = prev.map((g, i) => (i === index ? { ...g, [field]: value } : g));
      const completed = next.filter((g) => g.p1 !== g.p2);
      const decided =
        completed.filter((g) => g.p1 > g.p2).length >= winsNeeded ||
        completed.filter((g) => g.p2 > g.p1).length >= winsNeeded;
      const last = next[next.length - 1];
      return last.p1 !== last.p2 && !decided && next.length < bestOf ? [...next, { p1: 0, p2: 0 }] : next;
    });
  };

  const makeKeyDownHandler = (gameIdx: number, field: "p1" | "p2") =>
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      const current = games[gameIdx]?.[field] ?? 0;
      const set = (v: number) => updateGame(gameIdx, field, v);

      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        set(Math.min(current < 10 ? current * 10 + Number(e.key) : Number(e.key), 99));
        return;
      }
      if (e.key === "Backspace") { e.preventDefault(); set(Math.floor(current / 10)); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); set(Math.min(current + 1, 99)); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); set(Math.max(current - 1, 0)); return; }
      if (e.key === "Tab") {
        e.preventDefault();
        const nextField = field === "p1" ? "p2" : "p1";
        const nextGame = field === "p2" ? gameIdx + 1 : gameIdx;
        inputRefs.current[nextGame]?.[nextField === "p1" ? 0 : 1]?.focus();
      }
    };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || !seriesWinnerId) return;
    setIsSubmitting(true);

    try {
      const [playersRes, matchesRes, seasonRes] = await Promise.all([
        fetch(`${API_BASE_URL}/players`),
        fetch(`${API_BASE_URL}/matches`),
        fetch(`${API_BASE_URL}/seasons/current`),
      ]);
      const allPlayers: Player[] = playersRes.ok ? await playersRes.json() : [];
      const beforeMatches: Match[] = matchesRes.ok ? await matchesRes.json() : [];
      const season: Season | null = seasonRes.ok ? await seasonRes.json() : null;
      const mmrConfig = season?.mmr;
      const beforeRatings = calculateEloRatings(allPlayers, beforeMatches, mmrConfig);

      const completedScores = games
        .filter((g) => g.p1 !== g.p2)
        .map((g) => [g.p1, g.p2] as [number, number]);

      const response = await fetch(
        `${API_BASE_URL}/tournaments/${tournament.id}/matches/${match.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "X-Ponghub-Token": token } : {}),
          },
          body: JSON.stringify({ winnerId: seriesWinnerId, scores: completedScores, format }),
        },
      );

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to record result");
      }

      const updated = (await response.json()) as Tournament;
      toast.success("Result recorded");
      setSavedTournament(updated);

      if (allPlayers.length > 0 && match.playerOneId && match.playerTwoId) {
        const afterMatchesRes = await fetch(`${API_BASE_URL}/matches`);
        const afterMatches: Match[] = afterMatchesRes.ok ? await afterMatchesRes.json() : [];
        const afterRatings = calculateEloRatings(allPlayers, afterMatches, mmrConfig);

        const changes: RatingChange[] = [];
        for (const pid of [match.playerOneId, match.playerTwoId]) {
          const before = beforeRatings.get(pid) ?? null;
          const after = afterRatings.get(pid) ?? null;
          if (before !== null && after !== null) {
            changes.push({ name: playerMap.get(pid) ?? String(pid), delta: Math.round(after - before) });
          }
        }
        if (changes.length > 0) setRatingChanges(changes);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to record result");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDone = () => {
    if (savedTournament) onSaved(savedTournament);
    else onClose();
  };

  const autoClose = useEffectEvent(handleDone);
  useEffect(() => {
    if (!savedTournament) return;
    const timer = setTimeout(autoClose, 5000);
    return () => clearTimeout(timer);
  }, [savedTournament]);

  return (
    <Dialog open onOpenChange={(open) => !open && (savedTournament ? handleDone() : onClose())}>
      <DialogContent className="max-w-md p-0">
        <DialogTitle className="sr-only">{isEditing ? "Edit Match Result" : "Record Match Result"}</DialogTitle>

        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-2xl border border-border bg-card p-8 shadow-sm"
        >
          <h2 className="text-base font-semibold text-muted-foreground">
            {isEditing ? "Edit Match Result" : "Record Match Result"}
          </h2>

          {/* Format picker */}
          {!savedTournament && (
            <div className="flex gap-2">
              {(["bo1", "bo3", "bo5"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => handleFormatChange(f)}
                  className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                    format === f
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:border-border"
                  }`}
                >
                  {f === "bo1" ? "Best of 1" : f === "bo3" ? "Best of 3" : "Best of 5"}
                </button>
              ))}
            </div>
          )}

          {/* Column headers */}
          <div className="grid grid-cols-[1fr_3rem_1fr] items-center gap-2">
            <span className="text-sm font-semibold text-muted-foreground truncate text-center">{p1Name}</span>
            <span />
            <span className="text-sm font-semibold text-muted-foreground truncate text-center">{p2Name}</span>
          </div>

          {/* Game rows */}
          <div className="space-y-3">
            {games.map((game, i) => {
              const gameOver = p1Wins >= winsNeeded || p2Wins >= winsNeeded;
              const thisDone = game.p1 !== game.p2;
              // Dim rows after series is decided
              const dimmed = gameOver && !thisDone;
              return (
                <div key={i} className={`grid grid-cols-[1fr_3rem_1fr] items-center gap-2 ${dimmed ? "opacity-30 pointer-events-none" : ""}`}>
                  <Input
                    ref={(el) => { (inputRefs.current[i] ??= [null, null])[0] = el; }}
                    type="text"
                    inputMode="numeric"
                    className="h-12 text-center text-xl font-bold"
                    value={game.p1}
                    onChange={(e) => { const n = Number.parseInt(e.target.value, 10); updateGame(i, "p1", Number.isNaN(n) ? 0 : Math.min(n, 99)); }}
                    onKeyDown={makeKeyDownHandler(i, "p1")}
                    readOnly={!!savedTournament}
                    autoFocus={i === 0}
                  />
                  <span className="text-center text-xs text-muted-foreground">
                    {bestOf > 1 ? `G${i + 1}` : "vs"}
                  </span>
                  <Input
                    ref={(el) => { (inputRefs.current[i] ??= [null, null])[1] = el; }}
                    type="text"
                    inputMode="numeric"
                    className="h-12 text-center text-xl font-bold"
                    value={game.p2}
                    onChange={(e) => { const n = Number.parseInt(e.target.value, 10); updateGame(i, "p2", Number.isNaN(n) ? 0 : Math.min(n, 99)); }}
                    onKeyDown={makeKeyDownHandler(i, "p2")}
                    readOnly={!!savedTournament}
                  />
                </div>
              );
            })}
          </div>

          {/* Series score (Bo3/Bo5) */}
          {bestOf > 1 && (p1Wins > 0 || p2Wins > 0) && (
            <div className="text-center text-sm text-muted-foreground">
              Series: <span className="font-semibold text-foreground">{p1Wins} – {p2Wins}</span>
              {winnerName && !savedTournament && (
                <> · Winner: <span className="font-semibold text-foreground">{winnerName}</span></>
              )}
            </div>
          )}

          {/* Winner / error (Bo1) */}
          {bestOf === 1 && (
            <div className="min-h-[1.25rem] text-center text-sm">
              {winnerName && !savedTournament && (
                <span className="text-muted-foreground">
                  Winner: <span className="font-semibold text-foreground">{winnerName}</span>
                </span>
              )}
              {!isValid && !savedTournament && (
                <span className="text-destructive">Scores cannot be equal</span>
              )}
            </div>
          )}

          {/* ELO changes */}
          {ratingChanges && (
            <div className="rounded-lg border border-border bg-muted/30 divide-y divide-border">
              {ratingChanges.map(({ name, delta }) => (
                <div key={name} className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-sm font-medium text-muted-foreground">{name}</span>
                  <span className={`text-sm font-semibold tabular-nums ${delta >= 0 ? "text-win" : "text-loss"}`}>
                    {delta >= 0 ? "+" : ""}{delta} ELO
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            {savedTournament ? (
              <Button type="button" onClick={handleDone}>Done</Button>
            ) : (
              <>
                <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
                <Button type="submit" disabled={!isValid || isSubmitting}>
                  {isSubmitting ? "Saving..." : isEditing ? "Update Result" : "Save Result"}
                </Button>
              </>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
