"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import { useAuthGate } from "@/components/auth/useAuthGate";
import BackdateField from "@/components/match-form/BackdateField";
import KeyboardHints from "@/components/match-form/KeyboardHints";
import MatchPreviewPanel from "@/components/match-form/MatchPreviewPanel";
import RecordedMatch, { type Recorded } from "@/components/match-form/RecordedMatch";
import ScoreStepper from "@/components/match-form/ScoreStepper";
import { useMatchData, type Ratings } from "@/components/match-form/useMatchData";
import { useMatchPreview } from "@/components/match-form/useMatchPreview";
import { useScoreKeys } from "@/components/match-form/useScoreKeys";
import { validateScores } from "@/features/matches/domain/matchRules";
import { useLeagueApi } from "@/components/league/useLeague";
import { INITIAL_RATING } from "@/lib/elo";
import { readErrorMessage } from "@/lib/responseError";
import type { CreateMatchRequest, Match, MmrConfig, Player } from "@/lib/types";
import { cn } from "@/lib/utils";

interface MatchResultFormProps {
  players: Player[];
  mmrConfig?: MmrConfig;
  initialPlayerOneId?: number;
  initialPlayerTwoId?: number;
  /** Player one's score first. Defaults to 11-9. */
  initialScores?: [number, number];
  /** Inside a dialog: no card of its own. */
  bare?: boolean;
  /** Hand the result back instead of recording it (the voice batch saves it later). */
  onSubmitResult?: (result: { winnerId: number; loserId: number; winnerScore: number; loserScore: number }) => void;
  submitLabel?: string;
}

const LABELS = ["Player one", "Player two"] as const;

function submissionError(hasPair: boolean, [one, two]: [number, number]): string | null {
  if (!hasPair) return "Pick two different players to record the match.";
  if (one === two) return "Scores must be different to determine a winner.";
  return validateScores(Math.max(one, two), Math.min(one, two)) || null;
}

/**
 * Record a match: two players, two scores, one button. Mobile first: big
 * pickers and steppers in two columns, the preview below them, and a
 * confirmation with both rating changes after recording.
 */
export default function MatchResultForm({
  players,
  mmrConfig,
  initialPlayerOneId,
  initialPlayerTwoId,
  initialScores,
  bare = false,
  onSubmitResult,
  submitLabel = "Record result",
}: MatchResultFormProps) {
  const api = useLeagueApi();
  const { ensureAllowed, authHeaders, handleUnauthorized } = useAuthGate("Sign in to record matches");
  const playerIndex = useMemo(() => new Map(players.map((player) => [player.id, player])), [players]);

  const [playerOneId, setPlayerOneId] = useState<number | "">(initialPlayerOneId ?? "");
  const [playerTwoId, setPlayerTwoId] = useState<number | "">(initialPlayerTwoId ?? "");
  const [scores, setScores] = useState<[number, number]>(initialScores ?? [11, 9]);
  const [playedAt, setPlayedAt] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<Recorded | null>(null);

  const ids = [playerOneId, playerTwoId] as const;
  const hasPair = typeof playerOneId === "number" && typeof playerTwoId === "number" && playerOneId !== playerTwoId;
  const isTied = scores[0] === scores[1];

  const data = useMatchData(players, mmrConfig, playerOneId);
  const preview = useMatchPreview(playerOneId, playerTwoId);
  const { formRef, scoreRefs, scoreKeyDown } = useScoreKeys(scores, setScores, isSubmitting);
  const searchRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)] as const;

  const fallbackRating = mmrConfig?.initialRating ?? INITIAL_RATING;
  const describe = (match: Match, before: Ratings, after: Ratings): Recorded => {
    const player = (id: number) => {
      const rating = Math.round(after[id] ?? fallbackRating);
      return {
        id,
        name: playerIndex.get(id)?.name ?? "Unknown player",
        rating,
        delta: rating - Math.round(before[id] ?? fallbackRating),
      };
    };
    return { scores: match.scores, players: [player(match.playerIds[0]), player(match.playerIds[1])] };
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    const error = submissionError(hasPair, scores);
    if (error) {
      setSubmitError(error);
      return;
    }
    if (onSubmitResult) {
      const [one, two] = [playerOneId as number, playerTwoId as number];
      const oneWon = scores[0] > scores[1];
      onSubmitResult({
        winnerId: oneWon ? one : two,
        loserId: oneWon ? two : one,
        winnerScore: Math.max(...scores),
        loserScore: Math.min(...scores),
      });
      return;
    }
    if (!ensureAllowed("match.record")) return;

    setIsSubmitting(true);
    setRecorded(null);
    const winnerId = scores[0] > scores[1] ? playerOneId : playerTwoId;
    const payload: CreateMatchRequest & { playedAt?: string } = {
      playerOneId: playerOneId as number,
      playerTwoId: playerTwoId as number,
      winnerId: winnerId as number,
      scores,
      ...(playedAt !== null ? { playedAt } : {}),
    };

    try {
      const response = await fetch(`${api}/matches`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      });
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) throw new Error(await readErrorMessage(response, "Could not record match"));

      const match: Match = await response.json();
      preview.reload();
      searchRefs[0].current?.focus();
      const { before, after } = await data.reload();
      setRecorded(describe(match, before, after));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not record match";
      console.error("Could not record match", error);
      setSubmitError(message);
      toast.error("Could not record match", { description: message, duration: 2500, className: "text-base" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const pick = (index: 0 | 1) => (id: number | "") => {
    if (index === 0) {
      setPlayerOneId(id);
      if (id !== "") searchRefs[1].current?.focus();
    } else {
      setPlayerTwoId(id);
    }
  };

  return (
    <form
      ref={formRef}
      className={cn(
        "mx-auto flex w-full max-w-xl flex-col gap-4",
        !bare && "md:rounded-2xl md:border md:border-border md:bg-card md:p-6 md:shadow-sm",
      )}
      onSubmit={handleSubmit}
      data-name="match-form"
    >
      {/* Row by row, so Tab goes in reading order: both players, then both scores. */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:gap-x-6" data-name="participants-and-scores">
        {LABELS.map((label, i) => {
          const index = i as 0 | 1;
          const other = ids[index === 0 ? 1 : 0];
          return (
            <label key={label} className="flex min-w-0 flex-col gap-1.5">
              <span className="text-sm font-medium text-muted-foreground">{label}</span>
              <PlayerSearchSelect
                ref={searchRefs[index]}
                players={players}
                value={ids[index]}
                onChange={pick(index)}
                placeholder="Search player…"
                allowEmptyOption
                emptyOptionLabel="Clear selection"
                excludedIds={typeof other === "number" ? [other] : []}
                recentIds={index === 0 ? data.recentForPlayerOne : data.recentForPlayerTwo}
                autoFocus={index === 0}
              />
            </label>
          );
        })}
        {LABELS.map((label, i) => {
          const index = i as 0 | 1;
          return (
            <ScoreStepper
              key={label}
              label={label}
              value={scores[index]}
              leading={scores[index] > scores[index === 0 ? 1 : 0]}
              onChange={(value) => setScores(index === 0 ? [value, scores[1]] : [scores[0], value])}
              onKeyDown={scoreKeyDown(index)}
              inputRef={scoreRefs[index]}
            />
          );
        })}
      </div>

      <MatchPreviewPanel
        hasPair={hasPair}
        preview={preview.preview}
        isLoading={preview.isLoading}
        error={preview.error}
        onRetry={preview.reload}
        ratings={data.ratings}
        mmrConfig={mmrConfig}
        isNemesisOf={data.isNemesisOf}
      />

      <RecordedMatch recorded={recorded} />

      <BackdateField onChange={setPlayedAt} />

      {submitError && (
        <p role="alert" className="text-sm text-warning">
          {submitError}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Button type="submit" className="h-12 w-full text-base" disabled={isSubmitting || !hasPair || isTied}>
          {isSubmitting ? (
            <span className="flex items-center justify-center gap-2">
              <span
                className="size-4 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground"
                aria-hidden="true"
              />
              Recording…
            </span>
          ) : (
            submitLabel
          )}
        </Button>
        {isTied && <p className="text-center text-xs text-muted-foreground">Adjust one score to set the winner.</p>}
        <KeyboardHints />
      </div>
    </form>
  );
}
