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
import { Segmented } from "./Segmented";
import { useAuth } from "@/components/auth/AuthContext";
import { useGroupApi } from "@/components/group/useGroup";
import { calculateEloRatings } from "@/lib/elo";
import { normalizeScores } from "@/lib/tournamentUtils";
import { TOURNAMENT_FORMATS, bestOf as lengthOf, formatLabel, requiredFormat } from "@/lib/tournamentSeries";
import { typeDigit } from "@/lib/matchScores";
import { scoreSelected, selectScoreOnFocus } from "@/components/match-form/scoreInput";
import type { Match, Player, Season, Tournament, TournamentFormat, TournamentMatch, PlayerIdentity } from "@/lib/types";

type RatingChange = { name: string; delta: number };
type GameScore = { p1: number; p2: number };

type RecordMatchDialogProps = {
  tournament: Tournament;
  match: TournamentMatch;
  players: PlayerIdentity[];
  onClose: () => void;
  onSaved: (updated: Tournament) => void;
  /** Where focus goes once the dialog has closed (it has no trigger to return to). */
  onCloseAutoFocus?: (event: Event) => void;
};

export function RecordMatchDialog({
  tournament,
  match,
  players,
  onClose,
  onSaved,
  onCloseAutoFocus,
}: RecordMatchDialogProps) {
  const api = useGroupApi();
  const { token } = useAuth();
  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);

  const p1Name = match.playerOneId ? (playerMap.get(match.playerOneId) ?? "Player 1") : "TBD";
  const p2Name = match.playerTwoId ? (playerMap.get(match.playerTwoId) ?? "Player 2") : "TBD";

  const isEditing = match.winnerId !== undefined;

  // A tournament with set series lengths decides this match's; otherwise it's picked here.
  const required = requiredFormat(tournament, match);
  const [picked, setFormat] = useState<TournamentFormat>(match.format ?? "bo1");
  const format = required ?? picked;
  const bestOf = lengthOf(format);
  const winsNeeded = Math.ceil(bestOf / 2);

  const initGames = (): GameScore[] => {
    const normalized = normalizeScores(match.scores);
    if (normalized.length > 0) {
      return normalized.map(([p1, p2]) => ({ p1, p2 }));
    }
    return [bestOf === 1 ? { p1: 11, p2: 9 } : { p1: 0, p2: 0 }];
  };

  const [games, setGames] = useState<GameScore[]>(initGames);

  const handleFormatChange = (f: TournamentFormat) => {
    setFormat(f);
    setGames([f === "bo1" ? { p1: 11, p2: 9 } : { p1: 0, p2: 0 }]);
  };
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedTournament, setSavedTournament] = useState<Tournament | null>(null);
  const [ratingChanges, setRatingChanges] = useState<RatingChange[] | null>(null);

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
        set(typeDigit(current, Number(e.key), scoreSelected(e.currentTarget)));
        return;
      }
      if (e.key === "Backspace") { e.preventDefault(); set(Math.floor(current / 10)); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); set(Math.min(current + 1, 99)); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); set(Math.max(current - 1, 0)); return; }
      // Tab is the browser's: the boxes are in the tab order, then Save.
    };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || !seriesWinnerId) return;
    setIsSubmitting(true);

    try {
      const [playersRes, matchesRes, seasonRes] = await Promise.all([
        fetch(`${api}/players`),
        fetch(`${api}/matches`),
        fetch(`${api}/seasons/current`),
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
        `${api}/tournaments/${tournament.id}/matches/${match.id}`,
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
        throw new Error(data.error ?? "Could not record result");
      }

      const updated = (await response.json()) as Tournament;
      toast.success("Result recorded");
      setSavedTournament(updated);

      if (allPlayers.length > 0 && match.playerOneId && match.playerTwoId) {
        const afterMatchesRes = await fetch(`${api}/matches`);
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
      toast.error(error instanceof Error ? error.message : "Could not record result");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDone = () => {
    if (savedTournament) onSaved(savedTournament);
    else onClose();
  };

  // Once saved, the scores are read-only: focus goes to Done, so Enter closes the dialog.
  const doneRef = useRef<HTMLButtonElement>(null);
  const autoClose = useEffectEvent(handleDone);
  useEffect(() => {
    if (!savedTournament) return;
    doneRef.current?.focus();
    const timer = setTimeout(autoClose, 5000);
    return () => clearTimeout(timer);
  }, [savedTournament]);

  const title = isEditing ? "Edit result" : "Record match";
  const decided = p1Wins >= winsNeeded || p2Wins >= winsNeeded;

  return (
    <Dialog open onOpenChange={(open) => !open && (savedTournament ? handleDone() : onClose())}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto p-0"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
          <DialogTitle className="pr-8">{title}</DialogTitle>

          {!savedTournament && required && <p className="text-sm text-muted-foreground">{formatLabel(required)}</p>}
          {!savedTournament && !required && (
            <Segmented
              label="Series length"
              value={format}
              onChange={(f) => handleFormatChange(f as TournamentFormat)}
              options={TOURNAMENT_FORMATS.map((f) => ({ value: f, label: `Bo${lengthOf(f)}`, title: formatLabel(f) }))}
            />
          )}

          <div className="space-y-2">
            <div className="grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] items-end gap-2">
              <span className="truncate text-center text-sm font-semibold text-foreground" title={p1Name}>{p1Name}</span>
              <span />
              <span className="truncate text-center text-sm font-semibold text-foreground" title={p2Name}>{p2Name}</span>
            </div>
            {games.map((game, i) => {
              // Dim rows left over once the series is decided
              const dimmed = decided && game.p1 === game.p2;
              const input = (field: "p1" | "p2", who: string) => (
                <Input
                  type="text"
                  inputMode="numeric"
                  aria-label={`${who}, ${bestOf > 1 ? `match ${i + 1}` : "points"}`}
                  className="h-14 text-center font-stats text-2xl"
                  value={game[field]}
                  onChange={(e) => { const n = Number.parseInt(e.target.value, 10); updateGame(i, field, Number.isNaN(n) ? 0 : Math.min(n, 99)); }}
                  onKeyDown={makeKeyDownHandler(i, field)}
                  readOnly={!!savedTournament}
                  autoFocus={i === 0 && field === "p1"}
                  // Rows left over once the series is decided are out of the tab order too.
                  tabIndex={dimmed ? -1 : undefined}
                  {...selectScoreOnFocus}
                />
              );
              return (
                <div key={i} className={`grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] items-center gap-2 ${dimmed ? "pointer-events-none opacity-30" : ""}`}>
                  {input("p1", p1Name)}
                  <span className="text-center font-stats text-xs text-muted-foreground">{bestOf > 1 ? i + 1 : "–"}</span>
                  {input("p2", p2Name)}
                </div>
              );
            })}
          </div>

          <p className="min-h-5 text-center text-sm text-muted-foreground" aria-live="polite">
            {bestOf > 1 && (p1Wins > 0 || p2Wins > 0) && (
              <>Series <span className="font-stats text-foreground">{p1Wins} – {p2Wins}</span></>
            )}
            {winnerName && !savedTournament && (
              <>{bestOf > 1 && " · "}Winner: <span className="font-semibold text-foreground">{winnerName}</span></>
            )}
            {bestOf === 1 && !isValid && !savedTournament && <span className="text-destructive">Scores cannot be equal</span>}
          </p>

          {ratingChanges && (
            <ul className="divide-y divide-border rounded-lg border border-border bg-muted/30">
              {ratingChanges.map(({ name, delta }) => (
                <li key={name} className="flex min-h-11 items-center justify-between gap-3 px-4">
                  <span className="min-w-0 truncate text-sm text-foreground" title={name}>{name}</span>
                  <span className={`shrink-0 font-stats text-sm ${delta >= 0 ? "text-win" : "text-loss"}`}>
                    {delta >= 0 ? "+" : ""}{delta} ELO
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {savedTournament ? (
              <Button ref={doneRef} type="button" className="h-11 sm:h-10" onClick={handleDone}>Done</Button>
            ) : (
              <>
                <Button type="button" variant="ghost" className="h-11 sm:h-10" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
                <Button type="submit" className="h-11 sm:h-10" disabled={!isValid || isSubmitting}>
                  {isSubmitting ? "Saving…" : isEditing ? "Update result" : "Save result"}
                </Button>
              </>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
