"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/config";
import type {
  CreateMatchRequest,
  Match,
  MatchPreview,
  MmrConfig,
  Player,
} from "@/lib/types";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { getRatingTier } from "@/lib/ratingTiers";
import { validateScores } from "@/lib/matchValidation";
import { useAuthGate } from "@/components/auth/useAuthGate";
import { stepScore } from "@/lib/matchScores";

interface MatchResultFormProps {
  players: Player[];
  mmrConfig?: MmrConfig;
  initialPlayerOneId?: number;
  initialPlayerTwoId?: number;
}

const DEFAULT_LOCALE = "en-US";

const percentageFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const MATCH_TOTALS_VISIBLE = isFeatureEnabled("leaderboardMatchTotals");

export default function MatchResultForm({
  players,
  mmrConfig,
  initialPlayerOneId,
  initialPlayerTwoId,
}: MatchResultFormProps) {
  const authPrompt = "Sign in to record matches";
  const { ensureAuthenticated, authHeaders, handleUnauthorized } = useAuthGate(authPrompt);

  const playerIndex = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  );

  const [playerOneId, setPlayerOneId] = useState<number | "">(
    initialPlayerOneId ?? "",
  );
  const [playerTwoId, setPlayerTwoId] = useState<number | "">(
    initialPlayerTwoId ?? "",
  );
  const [playerOneScore, setPlayerOneScore] = useState<number>(11);
  const [playerTwoScore, setPlayerTwoScore] = useState<number>(9);
  const [playedAt, setPlayedAt] = useState<string | null>(null);
  const [isBackdateOpen, setIsBackdateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [matchPreview, setMatchPreview] = useState<MatchPreview | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewRequestId = useRef(0);
  const [previewReloadKey, setPreviewReloadKey] = useState(0);
  const [ratings, setRatings] = useState<Record<number, number>>({});
  const [ratingChanges, setRatingChanges] = useState<Record<number, number>>({});
  const [matchHistory, setMatchHistory] = useState<Match[]>([]);

  const hasValidPlayers =
    typeof playerOneId === "number" &&
    typeof playerTwoId === "number" &&
    playerOneId !== playerTwoId;

  const playerOneHeadToHeadWinRate = matchPreview?.headToHead.playerOneWinRate ?? 0;
  const playerTwoHeadToHeadWinRate = matchPreview?.headToHead.playerTwoWinRate ?? 0;

  const triggerPreviewRefresh = () => {
    setPreviewReloadKey((key) => key + 1);
  };

  // Handle keyboard input for score fields
  const createScoreKeyDownHandler = (field: "one" | "two") => (event: React.KeyboardEvent<HTMLInputElement>) => {
    const currentScore = field === "one" ? playerOneScore : playerTwoScore;
    const setScore = field === "one" ? setPlayerOneScore : setPlayerTwoScore;

    // Number key input
    if (event.key >= "0" && event.key <= "9") {
      event.preventDefault();
      const digit = Number.parseInt(event.key, 10);
      let newScore = currentScore < 10 ? currentScore * 10 + digit : digit;
      newScore = Math.min(newScore, 99);
      setScore(newScore);
      return;
    }

    // Backspace to clear
    if (event.key === "Backspace") {
      event.preventDefault();
      setScore(Math.floor(currentScore / 10));
      return;
    }

    // Arrow keys to increment/decrement
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setScore(Math.min(currentScore + 1, 99));
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setScore(Math.max(currentScore - 1, 0));
      return;
    }

    // Shift+Tab or Tab to switch fields
    if (event.key === "Tab") {
      event.preventDefault();
      const nextField = field === "one" ? playerTwoScoreInputRef : playerOneScoreInputRef;
      nextField.current?.focus();
    }
  };

  // Refs for switching between score fields
  const playerOneScoreInputRef = useRef<HTMLInputElement>(null);
  const playerTwoScoreInputRef = useRef<HTMLInputElement>(null);
  const playerOneSearchRef = useRef<HTMLInputElement>(null);
  const playerTwoSearchRef = useRef<HTMLInputElement>(null);

  // Global keyboard shortcuts: Enter to submit, ←/→ to navigate score axis, Space to flip winner
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Fires in capture phase — aria-expanded reflects live state before React re-renders
      if (event.target instanceof HTMLElement && event.target.getAttribute("aria-expanded") === "true") return;
      // Let buttons handle Space/Enter natively (submit button click, etc.)
      if (event.target instanceof HTMLButtonElement) return;

      if (event.key === "Enter" && !event.isComposing) {
        const form = document.querySelector('form[data-name="match-form"]') as HTMLFormElement;
        if (form && !isSubmitting) {
          event.preventDefault();
          form.requestSubmit();
        }
        return;
      }

      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== " ") return;
      event.preventDefault();

      const [p1, p2] = stepScore(event.key, playerOneScore, playerTwoScore);
      setPlayerOneScore(p1);
      setPlayerTwoScore(p2);
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [playerOneScore, playerTwoScore, isSubmitting]);

  const loadRatings = useCallback(async (): Promise<{
    ratings: Record<number, number>;
    matches: Match[];
  }> => {
    try {
      const response = await fetch(`${API_BASE_URL}/matches`, {
        cache: "no-store",
      });

      if (!response.ok) {
        return { ratings: {}, matches: [] };
      }

      const matchHistory: Match[] = await response.json();
      const ratingMap = calculateEloRatings(players, matchHistory, mmrConfig);
      return { ratings: Object.fromEntries(ratingMap), matches: matchHistory };
    } catch {
      return { ratings: {}, matches: [] };
    }
  }, [players, mmrConfig]);

  const determineNemesis = useCallback(
    (playerId: number, opponentId: number): boolean => {
      if (matchHistory.length === 0) {
        return false;
      }

      const headToHeadMatches = matchHistory
        .filter((match) => match.playerIds.includes(playerId) && match.playerIds.includes(opponentId))
        .sort(
          (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime(),
        );

      let consecutiveLosses = 0;
      for (const match of headToHeadMatches) {
        if (match.winnerId === playerId) {
          break;
        }
        consecutiveLosses += 1;
        if (consecutiveLosses >= 3) {
          return true;
        }
      }

      return false;
    },
    [matchHistory],
  );

  useEffect(() => {
    let isActive = true;

    loadRatings().then(({ ratings: computedRatings, matches }) => {
      if (isActive) {
        setRatings(computedRatings);
        setMatchHistory(matches);
      }
    });

    return () => {
      isActive = false;
    };
  }, [loadRatings]);

  useEffect(() => {
    const resetPreview = () => {
      previewRequestId.current += 1;
      setMatchPreview(null);
      setPreviewError(null);
      setIsPreviewLoading(false);
    };

    if (
      typeof playerOneId !== "number" ||
      typeof playerTwoId !== "number" ||
      playerOneId === playerTwoId
    ) {
      resetPreview();
      return;
    }

    const currentRequestId = previewRequestId.current + 1;
    previewRequestId.current = currentRequestId;

    setIsPreviewLoading(true);
    setPreviewError(null);

    const controller = new AbortController();

    fetch(
      `${API_BASE_URL}/matchup?player_one=${playerOneId}&player_two=${playerTwoId}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!response.ok) {
          throw new Error("Failed to load matchup insights.");
        }
        return response.json() as Promise<MatchPreview>;
      })
      .then((payload) => {
        if (previewRequestId.current !== currentRequestId) {
          return;
        }
        setMatchPreview(payload);
      })
      .catch((error) => {
        if (previewRequestId.current !== currentRequestId) {
          return;
        }
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setMatchPreview(null);
        setPreviewError(
          error instanceof Error
            ? error.message
            : "Failed to load matchup insights.",
        );
      })
      .finally(() => {
        if (previewRequestId.current === currentRequestId) {
          setIsPreviewLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [playerOneId, playerTwoId, previewReloadKey]);

  const validateSubmission = (): boolean => {
    if (!hasValidPlayers) {
      setSubmitError("Pick two different players to record the match.");
      return false;
    }

    if (playerOneScore === playerTwoScore) {
      setSubmitError("Scores must be different to determine a winner.");
      return false;
    }

    const validateScoresResult = validateScores(
      Math.max(playerOneScore, playerTwoScore),
      Math.min(playerOneScore, playerTwoScore),
    );
    if (validateScoresResult) {
      setSubmitError(validateScoresResult);
      return false;
    }

    return true;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setRatingChanges({});

    if (!validateSubmission()) {
      return;
    }

    if (!ensureAuthenticated()) {
      return;
    }

    setIsSubmitting(true);

    // Determine winner based on higher score
    const winnerId = playerOneScore > playerTwoScore ? playerOneId : playerTwoId;
    const winnerScore = Math.max(playerOneScore, playerTwoScore);
    const loserScore = Math.min(playerOneScore, playerTwoScore);

    const scores: [number, number] =
      (winnerId as number) === (playerOneId as number)
        ? [winnerScore, loserScore]
        : [loserScore, winnerScore];

    const payload: CreateMatchRequest & { playedAt?: string } = {
      playerOneId: playerOneId as number,
      playerTwoId: playerTwoId as number,
      winnerId: winnerId as number,
      scores,
      ...(playedAt !== null ? { playedAt } : {}),
    };

    try {
      const response = await fetch(`${API_BASE_URL}/matches`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to record match");
      }

      const match: Match = await response.json();
      triggerPreviewRefresh();
      const playerA = playerIndex.get(match.playerIds[0])?.name ?? "Player A";
      const playerB = playerIndex.get(match.playerIds[1])?.name ?? "Player B";
      toast.success(`${playerA} vs ${playerB}`, {
        description: `Final score ${match.scores[0]}–${match.scores[1]}`,
        duration: 2500,
        className: "text-base",
      });

      playerOneSearchRef.current?.focus();

      const previousRatings = ratings;
      const { ratings: updatedRatings, matches: updatedMatchHistory } = await loadRatings();

      setMatchHistory(updatedMatchHistory);

      if (Object.keys(updatedRatings).length === 0) {
        return;
      }

      setRatings(updatedRatings);

      const deltas: Record<number, number> = {};
      for (const playerId of match.playerIds) {
        const fallbackRating = mmrConfig?.initialRating ?? INITIAL_RATING;
        const before = previousRatings[playerId] ?? fallbackRating;
        const after = updatedRatings[playerId] ?? fallbackRating;
        const change = Math.round(after - before);
        if (change !== 0) {
          deltas[playerId] = change;
        }
      }

      if (Object.keys(deltas).length > 0) {
        setRatingChanges(deltas);
      }
    } catch (error) {
      console.error("Failed to record match", error);
      setSubmitError(
        error instanceof Error ? error.message : "Failed to record match",
      );
      toast.error("Could not record match", {
        description:
          error instanceof Error ? error.message : "An unexpected error occurred.",
        duration: 2500,
        className: "text-base",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="flex flex-col gap-6 lg:relative lg:flex-row lg:justify-center"
      data-name="match-form-shell"
    >
      <form
        className="w-full max-w-3xl space-y-8 rounded-2xl border border-border bg-card p-8 shadow-sm"
        onSubmit={handleSubmit}
        data-name="match-form"
      >
        <div className="grid gap-4 md:grid-cols-2" data-name="participants-and-scores">
          {/* Player One Section */}
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-muted-foreground">Player One</span>
              <PlayerSearchSelect
                ref={playerOneSearchRef}
                players={players}
                value={playerOneId}
                onChange={(id) => {
                  setPlayerOneId(id);
                  if (id !== "") playerTwoSearchRef.current?.focus();
                }}
                placeholder="Search player…"
                allowEmptyOption
                emptyOptionLabel="Clear selection"
                excludedIds={typeof playerTwoId === "number" ? [playerTwoId] : []}
                autoFocus
              />
            </label>
            <label className="flex flex-col gap-3">
              <div className="flex items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-shrink-0 px-4 py-2 text-xl font-bold"
                  onClick={() => setPlayerOneScore(Math.max(playerOneScore - 1, 0))}
                  tabIndex={-1}
                >
                  −
                </Button>
                <Input
                  ref={playerOneScoreInputRef}
                  type="text"
                  inputMode="numeric"
                  tabIndex={-1}
                  className="h-14 w-24 text-center text-2xl font-bold"
                  value={playerOneScore}
                  onChange={(event) => {
                    const next = Number.parseInt(event.target.value, 10);
                    setPlayerOneScore(Number.isNaN(next) ? 0 : Math.min(next, 99));
                  }}
                  onKeyDown={createScoreKeyDownHandler("one")}
                  aria-label="Player One score"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-shrink-0 px-4 py-2 text-xl font-bold"
                  onClick={() => setPlayerOneScore(Math.min(playerOneScore + 1, 99))}
                  tabIndex={-1}
                >
                  +
                </Button>
              </div>
            </label>
          </div>

          {/* Player Two Section */}
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-muted-foreground">Player Two</span>
              <PlayerSearchSelect
                ref={playerTwoSearchRef}
                players={players}
                value={playerTwoId}
                onChange={setPlayerTwoId}
                placeholder="Search player…"
                allowEmptyOption
                emptyOptionLabel="Clear selection"
                excludedIds={typeof playerOneId === "number" ? [playerOneId] : []}
              />
            </label>
            <label className="flex flex-col gap-3">
              <div className="flex items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-shrink-0 px-4 py-2 text-xl font-bold"
                  onClick={() => setPlayerTwoScore(Math.max(playerTwoScore - 1, 0))}
                  tabIndex={-1}
                >
                  −
                </Button>
                <Input
                  ref={playerTwoScoreInputRef}
                  type="text"
                  inputMode="numeric"
                  tabIndex={-1}
                  className="h-14 w-24 text-center text-2xl font-bold"
                  value={playerTwoScore}
                  onChange={(event) => {
                    const next = Number.parseInt(event.target.value, 10);
                    setPlayerTwoScore(Number.isNaN(next) ? 0 : Math.min(next, 99));
                  }}
                  onKeyDown={createScoreKeyDownHandler("two")}
                  aria-label="Player Two score"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-shrink-0 px-4 py-2 text-xl font-bold"
                  onClick={() => setPlayerTwoScore(Math.min(playerTwoScore + 1, 99))}
                  tabIndex={-1}
                >
                  +
                </Button>
              </div>
            </label>
          </div>
        </div>

        <div className="space-y-2" data-name="backdate-section">
          <button
            type="button"
            onClick={() => setIsBackdateOpen((open) => !open)}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
            aria-expanded={isBackdateOpen}
            aria-controls="backdate-panel"
          >
            <span>Backdate this match?</span>
            <span aria-hidden="true" className={`transition-transform ${isBackdateOpen ? "rotate-180" : ""}`}>▾</span>
          </button>
          {isBackdateOpen && (
            <div id="backdate-panel" className="rounded-lg border border-border bg-muted/30 p-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-muted-foreground">Match date &amp; time</span>
                <input
                  type="datetime-local"
                  className="rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  defaultValue={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                  onChange={(e) => setPlayedAt(e.target.value ? new Date(e.target.value).toISOString() : null)}
                />
                <span className="text-xs text-muted-foreground">Leave blank to use today&apos;s date.</span>
              </label>
            </div>
          )}
        </div>

        <div className="space-y-3" data-name="preview-section">
          <span className="text-sm font-semibold text-muted-foreground">
            Match preview
          </span>
          <div
            className="space-y-3 rounded-xl border border-border bg-muted/30 p-4"
            data-name="preview-card"
          >
            {!hasValidPlayers && (
              <p className="text-sm text-muted-foreground">
                Select two different players to see their overall stats side-by-side.
              </p>
            )}

            {hasValidPlayers && isPreviewLoading && (
              <p className="text-sm text-muted-foreground">Loading matchup stats…</p>
            )}

            {hasValidPlayers && previewError && (
              <div className="space-y-2">
                <p className="text-sm text-amber-600">{previewError}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewReloadKey((key) => key + 1)}
                >
                  Try again
                </Button>
              </div>
            )}

            {hasValidPlayers && !isPreviewLoading && !previewError && matchPreview && (
              <div className="space-y-4" data-name="preview-details">
                <div className="grid gap-4 md:grid-cols-2">
                  {[matchPreview.playerOne, matchPreview.playerTwo].map((player, index) => {
                    const opponentId = index === 0 ? matchPreview.playerTwo.id : matchPreview.playerOne.id;
                    const isNemesis = determineNemesis(opponentId, player.id);
                    const fallbackRating = mmrConfig?.initialRating ?? INITIAL_RATING;
                    const currentRating = Math.round(ratings[player.id] ?? fallbackRating);
                    const ratingDelta = ratingChanges[player.id];
                    const ratingTier = getRatingTier(currentRating, mmrConfig);
                    const totalMatches = player.currentSeason.wins + player.currentSeason.losses;
                    const winRate = totalMatches > 0 ? player.currentSeason.wins / totalMatches : 0;
                    return (
                      <div
                        key={player.id}
                        className="rounded-lg bg-card px-4 py-3 shadow-sm text-center"
                        data-name="preview-player-card"
                      >
                        <div className="flex items-center justify-center gap-3 mb-2">
                          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                            {player.name}
                          </p>
                          {isNemesis && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.25em] text-rose-600">
                              Nemesis
                            </span>
                          )}
                        </div>
                        <p className="text-lg font-semibold text-foreground">
                          {MATCH_TOTALS_VISIBLE
                            ? `${player.currentSeason.wins}-${player.currentSeason.losses}`
                            : percentageFormatter.format(winRate)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {MATCH_TOTALS_VISIBLE ? "Overall record" : "Overall win rate"}
                        </p>
                        <div className="mt-3">
                          <p className="flex items-center justify-center gap-2 text-sm font-semibold text-foreground">
                            <span
                              className={`inline-flex h-3 w-3 rounded-full ${ratingTier.dotClassName}`}
                              aria-hidden="true"
                            />
                            <span>{currentRating}</span>
                            {typeof ratingDelta === "number" && ratingDelta !== 0 && (
                              <span
                                className={`text-xs font-semibold ${
                                  ratingDelta > 0 ? "text-emerald-600" : "text-rose-600"
                                }`}
                              >
                                {ratingDelta > 0 ? `+${ratingDelta}` : String(ratingDelta)}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground">Current rating</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div
                  className="rounded-lg bg-card px-4 py-3 shadow-sm text-center"
                  data-name="preview-head-to-head"
                >
                  <p className="text-xs uppercase text-muted-foreground">Head to head</p>
                  <p className="text-lg font-semibold text-foreground">
                    {MATCH_TOTALS_VISIBLE
                      ? `${matchPreview.playerOne.name} ${matchPreview.headToHead.playerOneWins ?? 0}-${matchPreview.headToHead.playerTwoWins ?? 0} ${matchPreview.playerTwo.name}`
                      : `${matchPreview.playerOne.name} ${percentageFormatter.format(playerOneHeadToHeadWinRate)} - ${percentageFormatter.format(playerTwoHeadToHeadWinRate)} ${matchPreview.playerTwo.name}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {MATCH_TOTALS_VISIBLE ? `Matches logged: ${matchPreview.headToHead.totalMatches ?? 0}` : "Head-to-head win rate"}
                  </p>
                </div>
                <div className="text-right">
                  <Link
                    href={`/matchup?a=${typeof playerOneId === "number" ? playerOneId : ""}&b=${typeof playerTwoId === "number" ? playerTwoId : ""}`}
                    className="text-xs text-primary hover:underline underline-offset-4"
                  >
                    View full H2H →
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {submitError && (
          <p className="text-sm text-amber-600">{submitError}</p>
        )}

        <div className="space-y-2">
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={
              isSubmitting ||
              !hasValidPlayers ||
              playerOneScore === playerTwoScore
            }
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <span
                  className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  aria-hidden="true"
                />
                Recording…
              </span>
            ) : (
              "Record result"
            )}
          </Button>
          {playerOneScore === playerTwoScore && (
            <p className="text-xs text-center text-muted-foreground">
              Adjust one score to set the winner.
            </p>
          )}
          <p className="text-xs text-center text-muted-foreground">
            <kbd className="px-1.5 py-0.5 bg-muted rounded text-muted-foreground font-semibold">←</kbd>{" "}
            <kbd className="px-1.5 py-0.5 bg-muted rounded text-muted-foreground font-semibold">→</kbd>{" "}
            gap &middot;{" "}
            <kbd className="px-1.5 py-0.5 bg-muted rounded text-muted-foreground font-semibold">Space</kbd>{" "}
            swap winner &middot;{" "}
            <kbd className="px-1.5 py-0.5 bg-muted rounded text-muted-foreground font-semibold">Enter</kbd>{" "}
            submit
          </p>
        </div>
      </form>
    </div>
  );
}
