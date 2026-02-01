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
import PlayerSearchSelect from "@/app/components/PlayerSearchSelect";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { getRatingTier } from "@/lib/ratingTiers";
import { AUTH_HEADER_NAME, useAuth } from "@/app/components/auth/AuthContext";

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
  const { token, openLogin, logout, isAuthEnabled } = useAuth();
  const authPrompt = "Sign in to record matches";

  const ensureAuthenticated = (): boolean => {
    if (!isAuthEnabled) {
      return true;
    }
    if (!token) {
      toast.info(authPrompt, { className: "text-base", duration: 2500 });
      openLogin();
      return false;
    }
    return true;
  };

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

    if (!Number.isInteger(winnerScore) || !Number.isInteger(loserScore)) {
      setSubmitError("Scores must be whole numbers.");
      return false;
    }

    if (winnerScore < 0 || loserScore < 0) {
      setSubmitError("Scores cannot be negative.");
      return false;
    }

    if (winnerScore <= loserScore) {
      setSubmitError("Winner must have a higher score.");
      return false;
    }

    if (winnerScore < 11) {
      setSubmitError("Games go to at least 11 points.");
      return false;
    }

    if (Math.abs(winnerScore - loserScore) < 2) {
      setSubmitError("Games must be won by at least two points.");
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
          ...(token ? { [AUTH_HEADER_NAME]: token } : {}),
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        logout({ promptLogin: true });
        throw new Error(authPrompt);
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
      <aside
        className="lg:absolute lg:right-full lg:top-0 lg:mr-6 lg:w-60 lg:flex-none"
        data-name="match-quick-select-panel"
      >
        <div className="space-y-2" data-name="match-quick-select-content">
          <p className="text-[11px] font-semibold uppercase tracking-[0.35em] text-zinc-500">
            Previous matchups
          </p>
          {recentMatchups.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Play a few games to unlock quick match shortcuts.
            </p>
          ) : (
            <div className="space-y-2" data-name="match-quick-select-list">
              {recentMatchups.map((matchup) => (
                <button
                  key={matchup.key}
                  type="button"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-left text-sm font-medium text-zinc-800 transition hover:border-zinc-900 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
                  onClick={() => handlePreviousMatchupClick(matchup)}
                >
                  <span className="block text-xs font-semibold uppercase tracking-[0.25em] text-zinc-500">
                    Quick select
                  </span>
                  <span className="mt-1 block">
                    {matchup.playerOneName}
                    <span className="mx-1 text-zinc-400">vs</span>
                    {matchup.playerTwoName}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>

      <form
        className="w-full max-w-3xl space-y-8 rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm"
        onSubmit={handleSubmit}
        data-name="match-form"
      >
        <div className="space-y-3" data-name="participants-section">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Match participants
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-zinc-700">
                Player One
              </span>
              <PlayerSearchSelect
                players={players}
                value={playerOneId}
                onChange={(next) => {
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
                placeholder="Search player"
                allowEmptyOption
                emptyOptionLabel="Clear selection"
                excludedIds={
                  typeof playerTwoId === "number" ? [playerTwoId] : []
                }
              />
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-zinc-700">
                Player Two
              </span>
              <PlayerSearchSelect
                players={players}
                value={playerTwoId}
                onChange={(next) => {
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
                placeholder="Search player"
                allowEmptyOption
                emptyOptionLabel="Clear selection"
                excludedIds={
                  typeof playerOneId === "number" ? [playerOneId] : []
                }
              />
            </label>
          </div>
        </div>

        <div className="space-y-3" data-name="score-section">
          <span className="text-sm font-semibold text-zinc-700">Score</span>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase text-zinc-500">
                Winner points
              </span>
              <input
                type="number"
                min={0}
                className="h-12 rounded-lg border border-zinc-300 px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
                value={winnerScore}
                onChange={(event) => {
                  const next = Number.parseInt(event.target.value, 10);
                  setWinnerScore(Number.isNaN(next) ? 0 : next);
                }}
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase text-zinc-500">
                Loser points
              </span>
              <input
                type="number"
                min={0}
                className="h-12 rounded-lg border border-zinc-300 px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
                value={loserScore}
                onChange={(event) => {
                  const next = Number.parseInt(event.target.value, 10);
                  setLoserScore(Number.isNaN(next) ? 0 : next);
                }}
              />
            </label>
          </div>
          <p className="text-xs text-zinc-500">
            Reminder: first to 11 and win by two. Adjust the points if the rally went long.
          </p>
        </div>

        <div className="space-y-3" data-name="winner-section">
          <span className="text-sm font-semibold text-zinc-700">Winner</span>
          <div className="grid gap-3 md:grid-cols-2">
            {[playerOneId, playerTwoId].map((playerId, index) => {
              if (typeof playerId !== "number") {
                return null;
              }
              const player = playerIndex.get(playerId);
              if (!player) {
                return null;
              }
              const label = index === 0 ? "Player One" : "Player Two";
              const ratingChange = ratingChanges[playerId];
              return (
                <button
                  key={`${player.id}-${label}`}
                  type="button"
                  className={`rounded-xl border px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    winnerId === player.id
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900"
                  }`}
                  onClick={() => setWinnerId(player.id)}
                >
                  <p className="text-xs uppercase text-zinc-500">{label}</p>
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="text-lg font-semibold">{player.name}</p>
                    {typeof ratingChange === "number" && ratingChange !== 0 && (
                      <span
                        className={`text-sm font-semibold ${
                          ratingChange > 0 ? "text-emerald-500" : "text-rose-500"
                        }`}
                        aria-live="polite"
                      >
                        {ratingChange > 0 ? `+${ratingChange}` : String(ratingChange)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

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
                    const ratingTier = getRatingTier(currentRating);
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
