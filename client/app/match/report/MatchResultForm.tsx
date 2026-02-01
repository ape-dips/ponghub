"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/config";
import type {
  CreateMatchRequest,
  MatchPreview,
  MatchRecord,
  MmrConfig,
  Player,
} from "@/lib/types";
import { toast } from "sonner";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { getRatingTier } from "@/lib/ratingTiers";
import { validateScores } from "@/lib/matchValidation";
import { useAuthGate } from "@/app/components/auth/useAuthGate";
import QuickMatchupsPanel from "@/app/match/report/components/QuickMatchupsPanel";
import ScoreSection from "@/app/match/report/components/ScoreSection";
import ParticipantSelectors from "@/app/match/report/components/ParticipantSelectors";
import WinnerSelection from "@/app/match/report/components/WinnerSelection";

interface MatchResultFormProps {
  players: Player[];
  mmrConfig?: MmrConfig;
  initialPlayerOneId?: number;
  initialPlayerTwoId?: number;
}

type RecentMatchup = {
  key: string;
  playerOneId: number;
  playerTwoId: number;
  playerOneName: string;
  playerTwoName: string;
  lastPlayedAt: string;
};

const RECENT_MATCHUP_LIMIT = 5;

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
  const [winnerScore, setWinnerScore] = useState<number>(11);
  const [loserScore, setLoserScore] = useState<number>(9);
  const [winnerId, setWinnerId] = useState<number | "">(
    initialPlayerOneId && initialPlayerTwoId ? initialPlayerOneId : "",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [matchPreview, setMatchPreview] = useState<MatchPreview | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewRequestId = useRef(0);
  const [previewReloadKey, setPreviewReloadKey] = useState(0);
  const [ratings, setRatings] = useState<Record<number, number>>({});
  const [ratingChanges, setRatingChanges] = useState<Record<number, number>>({});
  const [matchHistory, setMatchHistory] = useState<MatchRecord[]>([]);

  const hasValidPlayers =
    typeof playerOneId === "number" &&
    typeof playerTwoId === "number" &&
    playerOneId !== playerTwoId;

  const headToHeadTotals = matchPreview?.headToHead.totalMatches ?? 0;
  const playerOneHeadToHeadWinRate =
    matchPreview && headToHeadTotals > 0
      ? matchPreview.headToHead.playerOneWins / headToHeadTotals
      : 0;
  const playerTwoHeadToHeadWinRate =
    matchPreview && headToHeadTotals > 0
      ? matchPreview.headToHead.playerTwoWins / headToHeadTotals
      : 0;

  const recentMatchups = useMemo(() => {
    if (matchHistory.length === 0) {
      return [] as RecentMatchup[];
    }

    const sortedMatches = [...matchHistory].sort(
      (a, b) => new Date(b.played_at).getTime() - new Date(a.played_at).getTime(),
    );

    const lookup = new Map<string, RecentMatchup>();

    for (const match of sortedMatches) {
      if (match.players.length !== 2) {
        continue;
      }

      const [firstParticipant, secondParticipant] = match.players;
      const firstPlayer = playerIndex.get(firstParticipant);
      const secondPlayer = playerIndex.get(secondParticipant);

      if (!firstPlayer || !secondPlayer) {
        continue;
      }

      const lowId = Math.min(firstParticipant, secondParticipant);
      const highId = Math.max(firstParticipant, secondParticipant);
      const key = `${lowId}-${highId}`;

      const existing = lookup.get(key);
      if (existing) {
        if (new Date(match.played_at).getTime() > new Date(existing.lastPlayedAt).getTime()) {
          lookup.set(key, {
            ...existing,
            lastPlayedAt: match.played_at,
          });
        }
        continue;
      }

      const orderedPlayerOne = firstParticipant === lowId ? firstPlayer : secondPlayer;
      const orderedPlayerTwo = firstParticipant === lowId ? secondPlayer : firstPlayer;

      lookup.set(key, {
        key,
        playerOneId: orderedPlayerOne.id,
        playerTwoId: orderedPlayerTwo.id,
        playerOneName: orderedPlayerOne.name,
        playerTwoName: orderedPlayerTwo.name,
        lastPlayedAt: match.played_at,
      });
    }

    const entries = Array.from(lookup.values());
    entries.sort((a, b) => new Date(b.lastPlayedAt).getTime() - new Date(a.lastPlayedAt).getTime());
    return entries.slice(0, RECENT_MATCHUP_LIMIT);
  }, [matchHistory, playerIndex]);

  const matchupByKey = useMemo(
    () => new Map(recentMatchups.map((matchup) => [matchup.key, matchup])),
    [recentMatchups],
  );

  const handlePreviousMatchupClick = useCallback((matchup: RecentMatchup) => {
    setPlayerOneId(matchup.playerOneId);
    setPlayerTwoId(matchup.playerTwoId);
    setWinnerId((current) =>
      current === matchup.playerOneId || current === matchup.playerTwoId ? current : "",
    );
    setSubmitError(null);
  }, []);

  const triggerPreviewRefresh = () => {
    setPreviewReloadKey((key) => key + 1);
  };

  const loadRatings = useCallback(async (): Promise<{
    ratings: Record<number, number>;
    matches: MatchRecord[];
  }> => {
    try {
      const response = await fetch(`${API_BASE_URL}/matches`, {
        cache: "no-store",
      });

      if (!response.ok) {
        return { ratings: {}, matches: [] };
      }

      const matchHistory: MatchRecord[] = await response.json();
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
        .filter((match) => match.players.includes(playerId) && match.players.includes(opponentId))
        .sort(
          (a, b) => new Date(b.played_at).getTime() - new Date(a.played_at).getTime(),
        );

      let consecutiveLosses = 0;
      for (const match of headToHeadMatches) {
        if (match.winner === playerId) {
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

    if (typeof winnerId !== "number") {
      setSubmitError("Select who won the match.");
      return false;
    }

    if (winnerId !== playerOneId && winnerId !== playerTwoId) {
      setSubmitError("Winner must be one of the selected players.");
      return false;
    }

    const scoreError = validateScores(winnerScore, loserScore);
    if (scoreError) {
      setSubmitError(scoreError);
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

    const scores: [number, number] =
      (winnerId as number) === (playerOneId as number)
        ? [winnerScore, loserScore]
        : [loserScore, winnerScore];

    const payload: CreateMatchRequest = {
      playerOneId: playerOneId as number,
      playerTwoId: playerTwoId as number,
      winnerId: winnerId as number,
      scores,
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
        handleUnauthorized(authPrompt);
      }

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to record match");
      }

      const match: MatchRecord = await response.json();
      triggerPreviewRefresh();
      const playerA = playerIndex.get(match.players[0])?.name ?? "Player A";
      const playerB = playerIndex.get(match.players[1])?.name ?? "Player B";
      toast.success(`${playerA} vs ${playerB}`, {
        description: `Final score ${match.scores[0]}–${match.scores[1]}`,
        duration: 2500,
        className: "text-base",
      });

      const previousRatings = ratings;
      const { ratings: updatedRatings, matches: updatedMatchHistory } = await loadRatings();

      setMatchHistory(updatedMatchHistory);

      if (Object.keys(updatedRatings).length === 0) {
        return;
      }

      setRatings(updatedRatings);

      const deltas: Record<number, number> = {};
      for (const playerId of match.players) {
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
      <QuickMatchupsPanel
        matchups={recentMatchups}
        onSelect={(key) => {
          const matchup = matchupByKey.get(key);
          if (matchup) {
            handlePreviousMatchupClick(matchup);
          }
        }}
        renderButtonLabel={(matchup) => (
          <>
            {matchup.playerOneName}
            <span className="mx-1 text-zinc-400">vs</span>
            {matchup.playerTwoName}
          </>
        )}
      />

      <form
        className="w-full max-w-3xl space-y-8 rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm"
        onSubmit={handleSubmit}
        data-name="match-form"
      >
        <ParticipantSelectors
          players={players}
          playerOneId={playerOneId}
          playerTwoId={playerTwoId}
          onPlayerOneChange={(next) => {
            const previous = playerOneId;
            setPlayerOneId(next);
            if (
              typeof previous === "number" &&
              typeof winnerId === "number" &&
              winnerId === previous
            ) {
              setWinnerId(typeof next === "number" ? next : "");
            }
          }}
          onPlayerTwoChange={(next) => {
            const previous = playerTwoId;
            setPlayerTwoId(next);
            if (
              typeof previous === "number" &&
              typeof winnerId === "number" &&
              winnerId === previous
            ) {
              setWinnerId(typeof next === "number" ? next : "");
            }
          }}
        />

        <ScoreSection
          winnerScore={winnerScore}
          loserScore={loserScore}
          onWinnerScoreChange={setWinnerScore}
          onLoserScoreChange={setLoserScore}
        />

        <WinnerSelection
          playerIndex={playerIndex}
          playerOneId={playerOneId}
          playerTwoId={playerTwoId}
          winnerId={winnerId}
          ratingChanges={ratingChanges}
          onSelectWinner={setWinnerId}
        />

        <div className="space-y-3" data-name="preview-section">
          <span className="text-sm font-semibold text-zinc-700">
            Match preview
          </span>
          <div
            className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4"
            data-name="preview-card"
          >
            {!hasValidPlayers && (
              <p className="text-sm text-zinc-500">
                Select two different players to see their overall stats side-by-side.
              </p>
            )}

            {hasValidPlayers && isPreviewLoading && (
              <p className="text-sm text-zinc-500">Loading matchup stats…</p>
            )}

            {hasValidPlayers && previewError && (
              <div className="space-y-2">
                <p className="text-sm text-amber-600">{previewError}</p>
                <button
                  type="button"
                  className="inline-flex rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
                  onClick={() => setPreviewReloadKey((key) => key + 1)}
                >
                  Try again
                </button>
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
                        className="rounded-lg bg-white px-4 py-3 shadow-sm"
                        data-name="preview-player-card"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                              {player.name}
                            </p>
                          </div>
                          {isNemesis && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.25em] text-rose-600">
                              Nemesis
                            </span>
                          )}
                        </div>
                        <p className="text-lg font-semibold text-zinc-900">
                          {MATCH_TOTALS_VISIBLE
                            ? `${player.currentSeason.wins}-${player.currentSeason.losses}`
                            : percentageFormatter.format(winRate)}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {MATCH_TOTALS_VISIBLE ? "Overall record" : "Overall win rate"}
                        </p>
                        <div className="mt-3">
                          <p className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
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
                          <p className="text-xs text-zinc-500">Current rating</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div
                  className="rounded-lg bg-white px-4 py-3 shadow-sm"
                  data-name="preview-head-to-head"
                >
                  <p className="text-xs uppercase text-zinc-500">Head to head</p>
                  <p className="text-lg font-semibold text-zinc-900">
                    {MATCH_TOTALS_VISIBLE
                      ? `${matchPreview.playerOne.name} ${matchPreview.headToHead.playerOneWins}-${matchPreview.headToHead.playerTwoWins} ${matchPreview.playerTwo.name}`
                      : `${matchPreview.playerOne.name} ${percentageFormatter.format(playerOneHeadToHeadWinRate)} - ${percentageFormatter.format(playerTwoHeadToHeadWinRate)} ${matchPreview.playerTwo.name}`}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {MATCH_TOTALS_VISIBLE ? `Matches logged: ${matchPreview.headToHead.totalMatches}` : "Head-to-head win rate"}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {submitError && (
          <p className="text-sm text-amber-600">{submitError}</p>
        )}

        <button
          type="submit"
          className="w-full rounded-full bg-zinc-900 py-3 text-base font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
          disabled={
            isSubmitting ||
            !hasValidPlayers ||
            typeof winnerId !== "number"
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
        </button>

        {isSubmitting && !submitError && (
          <p className="text-sm text-zinc-500" aria-live="polite">
            Logging the match on the server. Hang tight!
          </p>
        )}
      </form>
    </div>
  );
}
