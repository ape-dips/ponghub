"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import PlayerSearchSelect from "@/app/components/PlayerSearchSelect";
import { API_BASE_URL } from "@/lib/config";
import { isFeatureEnabled } from "@/lib/featureToggles";
import type { MatchRecord, Player, UpdateMatchRequest } from "@/lib/types";
import { AUTH_HEADER_NAME, useAuth } from "@/app/components/auth/AuthContext";

type DayFilterValue = "all" | "today" | "yesterday" | "last7" | "last30";

type DayFilterRange = {
  start?: Date;
  end?: Date;
};

const startOfDay = (value: Date): Date => {
  const next = new Date(value);
  next.setHours(0, 0, 0, 0);
  return next;
};

const addDays = (value: Date, amount: number): Date => {
  const next = new Date(value);
  next.setDate(next.getDate() + amount);
  return next;
};

const DAY_FILTER_OPTIONS: Array<{ label: string; value: DayFilterValue }> = [
  { label: "Any day", value: "all" },
  { label: "Today", value: "today" },
  { label: "Yesterday", value: "yesterday" },
  { label: "Last 7 days", value: "last7" },
  { label: "Last 30 days", value: "last30" },
];

type MatchHistoryManagerProps = {
  initialMatches: MatchRecord[];
  players: Player[];
};

type MatchDraft = {
  playerOneId: number | "";
  playerTwoId: number | "";
  playerOneScore: string;
  playerTwoScore: string;
  winnerId: number | "";
};

const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(iso));

export default function MatchHistoryManager({
  initialMatches,
  players,
}: MatchHistoryManagerProps) {
  const [matches, setMatches] = useState<MatchRecord[]>(initialMatches);
  const [editingMatchId, setEditingMatchId] = useState<number | null>(null);
  const [draft, setDraft] = useState<MatchDraft | null>(null);
  const [savingMatchId, setSavingMatchId] = useState<number | null>(null);
  const [deletingMatchId, setDeletingMatchId] = useState<number | null>(null);
  const [filterPlayerOneId, setFilterPlayerOneId] = useState<number | "">("");
  const [filterPlayerTwoId, setFilterPlayerTwoId] = useState<number | "">("");
  const [dayFilter, setDayFilter] = useState<DayFilterValue>("all");

  const leaderboardTotalsVisible = isFeatureEnabled("leaderboardMatchTotals");

  const playerIndex = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  );

  const sortedPlayers = useMemo(
    () => [...players].sort((a, b) => a.name.localeCompare(b.name)),
    [players],
  );

  const sortedMatches = useMemo(
    () =>
      [...matches].sort(
        (a, b) =>
          new Date(b.played_at).getTime() - new Date(a.played_at).getTime(),
      ),
    [matches],
  );

  const { token, openLogin, logout, isAuthEnabled } = useAuth();
  const authPrompt = "Sign in to manage match history";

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

  const dayFilterRange = useMemo<DayFilterRange>(() => {
    const now = new Date();
    const todayStart = startOfDay(now);

    switch (dayFilter) {
      case "today": {
        return { start: todayStart, end: addDays(todayStart, 1) };
      }
      case "yesterday": {
        const start = addDays(todayStart, -1);
        return { start, end: todayStart };
      }
      case "last7": {
        const start = addDays(todayStart, -6);
        return { start, end: addDays(todayStart, 1) };
      }
      case "last30": {
        const start = addDays(todayStart, -29);
        return { start, end: addDays(todayStart, 1) };
      }
      default:
        return {};
    }
  }, [dayFilter]);

  const filteredMatches = useMemo(() => {
    const { start: dayStart, end: dayEnd } = dayFilterRange;
    const requiresDayCheck = Boolean(dayStart || dayEnd);

    return sortedMatches.filter((match) => {
      if (editingMatchId === match.id) {
        return true;
      }

      if (requiresDayCheck) {
        const matchDate = new Date(match.played_at);
        if (dayStart && matchDate < dayStart) {
          return false;
        }
        if (dayEnd && matchDate >= dayEnd) {
          return false;
        }
      }

      const participants = match.players;
      const hasPrimary =
        typeof filterPlayerOneId === "number"
          ? participants.includes(filterPlayerOneId)
          : true;
      const hasSecondary =
        typeof filterPlayerTwoId === "number"
          ? participants.includes(filterPlayerTwoId)
          : true;

      const primaryActive = typeof filterPlayerOneId === "number";
      const secondaryActive = typeof filterPlayerTwoId === "number";

      if (primaryActive && secondaryActive) {
        if (filterPlayerOneId === filterPlayerTwoId) {
          return hasPrimary;
        }
        return hasPrimary && hasSecondary;
      }

      if (primaryActive) {
        return hasPrimary;
      }

      if (secondaryActive) {
        return hasSecondary;
      }

      return true;
    });
  }, [sortedMatches, filterPlayerOneId, filterPlayerTwoId, editingMatchId, dayFilterRange]);

  const hasActiveFilters =
    typeof filterPlayerOneId === "number" ||
    typeof filterPlayerTwoId === "number" ||
    dayFilter !== "all";

  const startEditing = (match: MatchRecord) => {
    setEditingMatchId(match.id);
    setDraft({
      playerOneId: match.players[0],
      playerTwoId: match.players[1],
      playerOneScore: String(match.scores[0]),
      playerTwoScore: String(match.scores[1]),
      winnerId: match.winner,
    });
  };

  const cancelEditing = () => {
    setEditingMatchId(null);
    setDraft(null);
  };

  const handleDelete = async (match: MatchRecord) => {
    const playerOne = playerIndex.get(match.players[0])?.name ?? "Player A";
    const playerTwo = playerIndex.get(match.players[1])?.name ?? "Player B";

    if (!ensureAuthenticated()) {
      return;
    }

    const confirmed = window.confirm(
      `Delete the match between ${playerOne} and ${playerTwo}? This action cannot be undone.`,
    );

    if (!confirmed) {
      return;
    }

    setDeletingMatchId(match.id);

    try {
      const response = await fetch(`${API_BASE_URL}/matches/${match.id}`, {
        method: "DELETE",
        headers: token ? { [AUTH_HEADER_NAME]: token } : {},
      });

      if (response.status === 401) {
        logout({ promptLogin: true });
        throw new Error(authPrompt);
      }

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to delete match");
      }

      setMatches((current) => current.filter((item) => item.id !== match.id));
      toast.success("Match removed", {
        description: `${playerOne} vs ${playerTwo} deleted from history`,
        className: "text-base",
        duration: 2500,
      });
    } catch (error) {
      toast.error("Could not delete match", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
        duration: 2500,
      });
    } finally {
      setDeletingMatchId(null);
    }
  };

  const applyDraftChange = <Key extends keyof MatchDraft>(key: Key, value: MatchDraft[Key]) => {
    setDraft((previous) => (previous ? { ...previous, [key]: value } : previous));
  };

  const validateDraft = (currentDraft: MatchDraft) => {
    const { playerOneId, playerTwoId, winnerId } = currentDraft;

    if (typeof playerOneId !== "number" || typeof playerTwoId !== "number") {
      toast.error("Pick two different players", {
        description: "Both player slots must be filled before saving",
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    if (playerOneId === playerTwoId) {
      toast.error("Players must differ", {
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    if (typeof winnerId !== "number" || ![playerOneId, playerTwoId].includes(winnerId)) {
      toast.error("Choose the winner", {
        description: "Winner must be one of the selected players",
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    const playerOneScore = Number.parseInt(currentDraft.playerOneScore, 10);
    const playerTwoScore = Number.parseInt(currentDraft.playerTwoScore, 10);

    if (Number.isNaN(playerOneScore) || Number.isNaN(playerTwoScore)) {
      toast.error("Enter valid scores", {
        description: "Scores must be whole numbers",
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    if (playerOneScore < 0 || playerTwoScore < 0) {
      toast.error("Scores cannot be negative", {
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    if (playerOneScore === playerTwoScore) {
      toast.error("Matches cannot tie", {
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    const winnerScore = winnerId === playerOneId ? playerOneScore : playerTwoScore;
    const loserScore = winnerId === playerOneId ? playerTwoScore : playerOneScore;

    if (winnerScore <= loserScore) {
      toast.error("Winner needs the higher score", {
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    if (winnerScore < 11) {
      toast.error("Winning score must reach 11", {
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    if (Math.abs(playerOneScore - playerTwoScore) < 2) {
      toast.error("Must win by two", {
        className: "text-base",
        duration: 2500,
      });
      return null;
    }

    return {
      playerOneId,
      playerTwoId,
      winnerId,
      scores: [playerOneScore, playerTwoScore] as [number, number],
    } satisfies UpdateMatchRequest;
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>, match: MatchRecord) => {
    event.preventDefault();
    if (!draft) {
      return;
    }

    const payload = validateDraft(draft);
    if (!payload) {
      return;
    }

    if (!ensureAuthenticated()) {
      return;
    }

    setSavingMatchId(match.id);

    try {
      const response = await fetch(`${API_BASE_URL}/matches/${match.id}`, {
        method: "PUT",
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
        throw new Error(message || "Failed to update match");
      }

      const updatedMatch: MatchRecord = await response.json();
      setMatches((current) =>
        current.map((item) => (item.id === updatedMatch.id ? updatedMatch : item)),
      );

      const playerOne = playerIndex.get(updatedMatch.players[0])?.name ?? "Player A";
      const playerTwo = playerIndex.get(updatedMatch.players[1])?.name ?? "Player B";
      toast.success("Match updated", {
        description: `${playerOne} vs ${playerTwo} now ${updatedMatch.scores[0]}–${updatedMatch.scores[1]}`,
        className: "text-base",
        duration: 2500,
      });
      cancelEditing();
    } catch (error) {
      toast.error("Could not update match", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
        duration: 2500,
      });
    } finally {
      setSavingMatchId(null);
    }
  };

  if (matches.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        No matches recorded yet. Log a game to see it appear here instantly.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid gap-4 sm:flex sm:flex-wrap sm:gap-6">
          <label className="flex min-w-48 flex-col gap-2 text-sm">
            <span className="text-xs font-semibold uppercase text-zinc-500">Filter player</span>
            <PlayerSearchSelect
              players={sortedPlayers}
              value={filterPlayerOneId}
              onChange={(nextValue) => {
                setFilterPlayerOneId(nextValue);
                if (
                  typeof nextValue === "number" &&
                  typeof filterPlayerTwoId === "number" &&
                  filterPlayerTwoId === nextValue
                ) {
                  setFilterPlayerTwoId("");
                }
              }}
              placeholder="Any player"
              allowEmptyOption
              emptyOptionLabel="Any player"
              excludedIds={
                typeof filterPlayerTwoId === "number" ? [filterPlayerTwoId] : []
              }
            />
          </label>

          <label className="flex min-w-48 flex-col gap-2 text-sm">
            <span className="text-xs font-semibold uppercase text-zinc-500">And opponent</span>
            <PlayerSearchSelect
              players={sortedPlayers}
              value={filterPlayerTwoId}
              onChange={(nextValue) => {
                setFilterPlayerTwoId(nextValue);
                if (
                  typeof nextValue === "number" &&
                  typeof filterPlayerOneId === "number" &&
                  filterPlayerOneId === nextValue
                ) {
                  setFilterPlayerOneId("");
                }
              }}
              placeholder="Any player"
              allowEmptyOption
              emptyOptionLabel="Any player"
              excludedIds={
                typeof filterPlayerOneId === "number" ? [filterPlayerOneId] : []
              }
            />
          </label>

          <label className="flex min-w-48 flex-col gap-2 text-sm">
            <span className="text-xs font-semibold uppercase text-zinc-500">Day filter</span>
            <select
              className="h-11 rounded-lg border border-zinc-300 bg-white px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
              value={dayFilter}
              onChange={(event) => setDayFilter(event.target.value as DayFilterValue)}
            >
              {DAY_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="button"
          className="inline-flex items-center justify-center rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:text-zinc-400"
          onClick={() => {
            setFilterPlayerOneId("");
            setFilterPlayerTwoId("");
            setDayFilter("all");
          }}
          disabled={!hasActiveFilters}
        >
          Clear filters
        </button>
      </div>

      {leaderboardTotalsVisible ? (
        <p className="text-sm text-zinc-600">
          {filteredMatches.length} {filteredMatches.length === 1 ? "match" : "matches"} match the current filters.
        </p>
      ) : null}

      {filteredMatches.length === 0 ? (
        <p className="text-sm text-zinc-600">
          No matches found for the selected players. Try updating the filters above.
        </p>
      ) : (
        <ul className="space-y-4">
          {filteredMatches.map((match) => {
        const playerOne = playerIndex.get(match.players[0]);
        const playerTwo = playerIndex.get(match.players[1]);
        const winner = playerIndex.get(match.winner);
        const isEditing = editingMatchId === match.id;
        const isSaving = savingMatchId === match.id;
        const isDeleting = deletingMatchId === match.id;

        const listKey = `${match.id}-${match.played_at}`;

        if (isEditing && draft) {
          return (
            <li
              key={listKey}
              className="flex flex-col gap-5 rounded-2xl border border-zinc-200 bg-zinc-50 p-5 shadow-sm transition hover:border-zinc-400 hover:shadow-md"
            >
              <form className="space-y-5" onSubmit={(event) => handleSave(event, match)}>
                <div className="space-y-2">
                  <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Players</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-2">
                      <span className="text-sm font-semibold text-zinc-700">Player One</span>
                      <select
                        className="h-11 rounded-lg border border-zinc-300 bg-white px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
                        value={draft.playerOneId === "" ? "" : String(draft.playerOneId)}
                        onChange={(event) => {
                          const nextValue = event.target.value === "" ? "" : Number(event.target.value);
                          setDraft((previous) => {
                            if (!previous) {
                              return previous;
                            }
                            const nextWinner =
                              typeof previous.winnerId === "number" && previous.winnerId === previous.playerOneId
                                ? nextValue
                                : previous.winnerId;
                            return {
                              ...previous,
                              playerOneId: nextValue,
                              winnerId: nextWinner,
                            };
                          });
                        }}
                        disabled={isSaving}
                      >
                        <option value="">Select player</option>
                        {sortedPlayers.map((player) => (
                          <option key={player.id} value={player.id} disabled={player.id === draft.playerTwoId}>
                            {player.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-2">
                      <span className="text-sm font-semibold text-zinc-700">Player Two</span>
                      <select
                        className="h-11 rounded-lg border border-zinc-300 bg-white px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
                        value={draft.playerTwoId === "" ? "" : String(draft.playerTwoId)}
                        onChange={(event) => {
                          const nextValue = event.target.value === "" ? "" : Number(event.target.value);
                          setDraft((previous) => {
                            if (!previous) {
                              return previous;
                            }
                            const nextWinner =
                              typeof previous.winnerId === "number" && previous.winnerId === previous.playerTwoId
                                ? nextValue
                                : previous.winnerId;
                            return {
                              ...previous,
                              playerTwoId: nextValue,
                              winnerId: nextWinner,
                            };
                          });
                        }}
                        disabled={isSaving}
                      >
                        <option value="">Select player</option>
                        {sortedPlayers.map((player) => (
                          <option key={player.id} value={player.id} disabled={player.id === draft.playerOneId}>
                            {player.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Scores</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-2">
                      <span className="text-xs font-semibold uppercase text-zinc-500">Player One points</span>
                      <input
                        type="number"
                        min={0}
                        className="h-11 rounded-lg border border-zinc-300 px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
                        value={draft.playerOneScore}
                        onChange={(event) => applyDraftChange("playerOneScore", event.target.value)}
                        disabled={isSaving}
                      />
                    </label>
                    <label className="flex flex-col gap-2">
                      <span className="text-xs font-semibold uppercase text-zinc-500">Player Two points</span>
                      <input
                        type="number"
                        min={0}
                        className="h-11 rounded-lg border border-zinc-300 px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
                        value={draft.playerTwoScore}
                        onChange={(event) => applyDraftChange("playerTwoScore", event.target.value)}
                        disabled={isSaving}
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Winner</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[draft.playerOneId, draft.playerTwoId].map((playerId, index) => {
                      if (typeof playerId !== "number") {
                        return (
                          <div
                            key={index}
                            className="rounded-xl border border-dashed border-zinc-300 px-4 py-3 text-sm text-zinc-500"
                          >
                            Select a player to choose the winner
                          </div>
                        );
                      }
                      const player = playerIndex.get(playerId);
                      if (!player) {
                        return null;
                      }
                      const label = index === 0 ? "Player One" : "Player Two";
                      const isActive = draft.winnerId === player.id;
                      return (
                        <button
                          key={player.id}
                          type="button"
                          className={`rounded-xl border px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
                            isActive
                              ? "border-zinc-900 bg-zinc-900 text-white"
                              : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900"
                          }`}
                          onClick={() => applyDraftChange("winnerId", player.id)}
                          disabled={isSaving}
                        >
                          <p className="text-xs uppercase text-zinc-500">{label}</p>
                          <p className="text-base font-semibold">{player.name}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-zinc-500">Recorded on {formatDate(match.played_at)}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-emerald-300"
                      disabled={isSaving}
                    >
                      {isSaving ? "Saving…" : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditing}
                      className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
                      disabled={isSaving}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </form>
            </li>
          );
        }

        return (
          <li
            key={listKey}
            className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 shadow-sm transition hover:border-zinc-400 hover:shadow-md sm:flex-row sm:items-center sm:justify-between sm:gap-6"
          >
            <div className="space-y-1">
              <p className="text-lg font-semibold text-zinc-900">
                {playerOne?.name ?? "Unknown"} {match.scores[0]}-{match.scores[1]} {playerTwo?.name ?? "Unknown"}
              </p>
              <p className="text-sm text-zinc-600">
                Winner: <span className="font-medium">{winner?.name ?? "Unknown"}</span>
              </p>
              <p className="text-xs text-zinc-500">{formatDate(match.played_at)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition disabled:cursor-not-allowed disabled:border-zinc-200 disabled:text-zinc-400 ${
                  editingMatchId !== null && editingMatchId !== match.id
                    ? "border-zinc-200 text-zinc-400"
                    : "border-zinc-300 text-zinc-700 hover:border-zinc-900 hover:text-zinc-900"
                }`}
                onClick={() => startEditing(match)}
                disabled={editingMatchId !== null && editingMatchId !== match.id}
                aria-label={`Edit match ${playerOne?.name ?? "Player One"} vs ${playerTwo?.name ?? "Player Two"}`}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                  className="h-4 w-4"
                >
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25Zm14.71-8.04c.39-.39.39-1.02 0-1.41l-2.5-2.5a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.99-1.67Z" />
                </svg>
              </button>
              <button
                type="button"
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition disabled:cursor-not-allowed ${
                  isDeleting
                    ? "border-rose-200 bg-rose-50 text-rose-500"
                    : "border-rose-200 text-rose-600 hover:border-rose-500 hover:text-rose-700"
                }`}
                onClick={() => handleDelete(match)}
                disabled={isDeleting}
                aria-label={`Delete match ${playerOne?.name ?? "Player One"} vs ${playerTwo?.name ?? "Player Two"}`}
              >
                {isDeleting ? (
                  <span className="text-xs font-semibold">…</span>
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                    className="h-4 w-4"
                  >
                    <path d="M9 3a1 1 0 0 0-1 1v1H4.75a.75.75 0 0 0 0 1.5H5.5l.78 11.05A2.75 2.75 0 0 0 9.02 20h5.96a2.75 2.75 0 0 0 2.74-2.45L18.5 6.5h.75a.75.75 0 0 0 0-1.5H16v-1a1 1 0 0 0-1-1H9Zm1 2h4v1h-4V5Zm-.75 4.75a.75.75 0 0 1 1.5 0v6.5a.75.75 0 0 1-1.5 0v-6.5Zm4 0a.75.75 0 0 1 1.5 0v6.5a.75.75 0 0 1-1.5 0v-6.5Z" />
                  </svg>
                )}
              </button>
            </div>
          </li>
        );
          })}
        </ul>
      )}
    </div>
  );
}
