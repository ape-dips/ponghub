"use client";

import { useEffect, useRef, useState } from "react";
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
import type { Player, Season, MatchRecord, Tournament, TournamentMatch, PlayerIdentity } from "@/lib/types";

type RatingChange = { name: string; delta: number };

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
  const playerMap = new Map(players.map((p) => [p.id, p.name]));

  const p1Name = match.playerOneId ? (playerMap.get(match.playerOneId) ?? "Player 1") : "TBD";
  const p2Name = match.playerTwoId ? (playerMap.get(match.playerTwoId) ?? "Player 2") : "TBD";

  const isEditing = match.winnerId !== undefined;
  const [p1Score, setP1Score] = useState(match.scores?.[0] ?? 11);
  const [p2Score, setP2Score] = useState(match.scores?.[1] ?? 9);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedTournament, setSavedTournament] = useState<Tournament | null>(null);
  const [ratingChanges, setRatingChanges] = useState<RatingChange[] | null>(null);

  const p1Ref = useRef<HTMLInputElement>(null);
  const p2Ref = useRef<HTMLInputElement>(null);

  const isValid = p1Score !== p2Score;
  const winnerId = p1Score > p2Score ? match.playerOneId : match.playerTwoId;
  const winnerName = isValid && winnerId ? playerMap.get(winnerId) : null;

  const createKeyDownHandler = (field: "one" | "two") => (e: React.KeyboardEvent<HTMLInputElement>) => {
    const current = field === "one" ? p1Score : p2Score;
    const setScore = field === "one" ? setP1Score : setP2Score;

    if (e.key >= "0" && e.key <= "9") {
      e.preventDefault();
      const digit = Number.parseInt(e.key, 10);
      setScore(Math.min(current < 10 ? current * 10 + digit : digit, 99));
      return;
    }
    if (e.key === "Backspace") { e.preventDefault(); setScore(Math.floor(current / 10)); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); setScore(Math.min(current + 1, 99)); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setScore(Math.max(current - 1, 0)); return; }
    if (e.key === "Tab") {
      e.preventDefault();
      (field === "one" ? p2Ref : p1Ref).current?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || !winnerId) return;
    setIsSubmitting(true);

    try {
      // Fetch pre-submit data: all players, match history, season config
      const [playersRes, matchesRes, seasonRes] = await Promise.all([
        fetch(`${API_BASE_URL}/players`),
        fetch(`${API_BASE_URL}/matches`),
        fetch(`${API_BASE_URL}/seasons/current`),
      ]);
      const allPlayers: Player[] = playersRes.ok ? await playersRes.json() : [];
      const beforeMatches: MatchRecord[] = matchesRes.ok ? await matchesRes.json() : [];
      const season: Season | null = seasonRes.ok ? await seasonRes.json() : null;
      const mmrConfig = season?.mmr;

      // Compute before ELO from full match history
      const beforeRatings = calculateEloRatings(allPlayers, beforeMatches, mmrConfig);

      // Record the result
      const response = await fetch(
        `${API_BASE_URL}/tournaments/${tournament.id}/matches/${match.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "X-Ponghub-Token": token } : {}),
          },
          body: JSON.stringify({ winnerId, scores: [p1Score, p2Score] }),
        },
      );

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to record result");
      }

      const updated = (await response.json()) as Tournament;
      toast.success("Result recorded");
      setSavedTournament(updated);

      // Fetch updated match history and compute after ELO
      if (allPlayers.length > 0 && match.playerOneId && match.playerTwoId) {
        const afterMatchesRes = await fetch(`${API_BASE_URL}/matches`);
        const afterMatches: MatchRecord[] = afterMatchesRes.ok ? await afterMatchesRes.json() : [];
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

  useEffect(() => {
    if (!savedTournament) return;
    const timer = setTimeout(handleDone, 5000);
    return () => clearTimeout(timer);
  }, [savedTournament]);

  return (
    <Dialog open onOpenChange={(open) => !open && (savedTournament ? handleDone() : onClose())}>
      <DialogContent className="max-w-md p-0">
        <DialogTitle className="sr-only">{isEditing ? "Edit Match Result" : "Record Match Result"}</DialogTitle>

        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm"
        >
          <h2 className="text-base font-semibold text-zinc-700">
            {isEditing ? "Edit Match Result" : "Record Match Result"}
          </h2>

          <div className="grid grid-cols-2 gap-4">
            {/* Player 1 */}
            <div className="flex flex-col gap-3">
              <span className="text-sm font-semibold text-zinc-700 truncate">{p1Name}</span>
              <div className="flex items-center justify-center gap-2">
                <Button type="button" variant="outline" size="lg" className="shrink-0 px-4 py-2 text-xl font-bold"
                  onClick={() => setP1Score(Math.max(p1Score - 1, 0))} disabled={!!savedTournament}>−</Button>
                <Input ref={p1Ref} type="text" inputMode="numeric"
                  className="h-14 w-20 text-center text-2xl font-bold"
                  value={p1Score}
                  onChange={(e) => { const n = Number.parseInt(e.target.value, 10); setP1Score(Number.isNaN(n) ? 0 : Math.min(n, 99)); }}
                  onKeyDown={createKeyDownHandler("one")}
                  readOnly={!!savedTournament}
                  autoFocus
                />
                <Button type="button" variant="outline" size="lg" className="shrink-0 px-4 py-2 text-xl font-bold"
                  onClick={() => setP1Score(Math.min(p1Score + 1, 99))} disabled={!!savedTournament}>+</Button>
              </div>
            </div>

            {/* Player 2 */}
            <div className="flex flex-col gap-3">
              <span className="text-sm font-semibold text-zinc-700 truncate">{p2Name}</span>
              <div className="flex items-center justify-center gap-2">
                <Button type="button" variant="outline" size="lg" className="shrink-0 px-4 py-2 text-xl font-bold"
                  onClick={() => setP2Score(Math.max(p2Score - 1, 0))} disabled={!!savedTournament}>−</Button>
                <Input ref={p2Ref} type="text" inputMode="numeric"
                  className="h-14 w-20 text-center text-2xl font-bold"
                  value={p2Score}
                  onChange={(e) => { const n = Number.parseInt(e.target.value, 10); setP2Score(Number.isNaN(n) ? 0 : Math.min(n, 99)); }}
                  onKeyDown={createKeyDownHandler("two")}
                  readOnly={!!savedTournament}
                />
                <Button type="button" variant="outline" size="lg" className="shrink-0 px-4 py-2 text-xl font-bold"
                  onClick={() => setP2Score(Math.min(p2Score + 1, 99))} disabled={!!savedTournament}>+</Button>
              </div>
            </div>
          </div>

          {/* Winner / error */}
          <div className="min-h-[1.25rem] text-center text-sm">
            {winnerName && !savedTournament && (
              <span className="text-zinc-500">
                Winner: <span className="font-semibold text-zinc-800">{winnerName}</span>
              </span>
            )}
            {!isValid && !savedTournament && (
              <span className="text-red-500">Scores cannot be equal</span>
            )}
          </div>

          {/* ELO changes */}
          {ratingChanges && (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 divide-y divide-zinc-100">
              {ratingChanges.map(({ name, delta }) => (
                <div key={name} className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-sm font-medium text-zinc-700">{name}</span>
                  <span className={`text-sm font-semibold tabular-nums ${delta >= 0 ? "text-emerald-600" : "text-red-500"}`}>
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
