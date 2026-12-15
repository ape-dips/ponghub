"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useLeagueApi } from "@/components/league/useLeague";
import { isFeatureEnabled } from "@/lib/featureToggles";
import type { Match, Player, UpdateMatchRequest } from "@/lib/types";
import { useAuthGate } from "@/components/auth/useAuthGate";
import { validateScores } from "@/features/matches/domain/matchRules";
import MatchHistoryFilters from "@/components/match-history/MatchHistoryFilters";
import MatchHistoryList from "@/components/match-history/MatchHistoryList";
import type { DayFilterValue, MatchDraft } from "@/components/match-history/types";
import { getDayFilterRange } from "@/components/match-history/utils";
import { useRowFocus } from "@/components/match-history/useRowFocus";
import { readErrorMessage } from "@/lib/responseError";

type MatchHistoryManagerProps = {
  initialMatches: Match[];
  players: Player[];
};

/** A refused edit: says why in a toast and saves nothing. */
const refuse = (title: string, description?: string) => {
  toast.error(title, { description, className: "text-base", duration: 2500 });
  return null;
};

export default function MatchHistoryManager({
  initialMatches,
  players,
}: MatchHistoryManagerProps) {
  const api = useLeagueApi();
  const [matches, setMatches] = useState<Match[]>(initialMatches);
  const [editingMatchId, setEditingMatchId] = useState<number | null>(null);
  const [draft, setDraft] = useState<MatchDraft | null>(null);
  const [savingMatchId, setSavingMatchId] = useState<number | null>(null);
  const [deletingMatchId, setDeletingMatchId] = useState<number | null>(null);
  const [filterPlayerOneId, setFilterPlayerOneId] = useState<number | "">("");
  const [filterPlayerTwoId, setFilterPlayerTwoId] = useState<number | "">("");
  const [dayFilter, setDayFilter] = useState<DayFilterValue>("all");

  const leaderboardTotalsVisible = isFeatureEnabled("leaderboardMatchTotals");
  const focusRow = useRowFocus();

  const playerIndex = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  );

  const sortedPlayers = useMemo(
    () => players.toSorted((a, b) => a.name.localeCompare(b.name)),
    [players],
  );

  const sortedMatches = useMemo(
    () =>
      matches.toSorted(
        (a, b) =>
          new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime(),
      ),
    [matches],
  );

  const authPrompt = "Sign in to manage match history";
  const { ensureAllowed, authHeaders, handleUnauthorized } = useAuthGate(authPrompt);

  const dayFilterRange = useMemo(() => getDayFilterRange(dayFilter), [dayFilter]);

  const filteredMatches = useMemo(() => {
    const { start: dayStart, end: dayEnd } = dayFilterRange;
    const requiresDayCheck = Boolean(dayStart || dayEnd);

    return sortedMatches.filter((match) => {
      if (editingMatchId === match.id) {
        return true;
      }

      if (requiresDayCheck) {
        const matchDate = new Date(match.recordedAt);
        if (dayStart && matchDate < dayStart) {
          return false;
        }
        if (dayEnd && matchDate >= dayEnd) {
          return false;
        }
      }

      const participants = match.playerIds;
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

  const startEditing = (match: Match) => {
    setEditingMatchId(match.id);
    setDraft({
      playerOneId: match.playerIds[0],
      playerTwoId: match.playerIds[1],
      playerOneScore: String(match.scores[0]),
      playerTwoScore: String(match.scores[1]),
      winnerId: match.winnerId,
    });
  };

  // Saving and cancelling both end here: focus goes back to the row's actions.
  const cancelEditing = () => {
    focusRow(editingMatchId);
    setEditingMatchId(null);
    setDraft(null);
  };

  const updateDraftPlayer = (slot: "playerOneId" | "playerTwoId", value: number | "") => {
    setDraft((previous) => {
      if (!previous) {
        return previous;
      }
      const previousId = previous[slot];
      const nextWinner =
        typeof previous.winnerId === "number" && previous.winnerId === previousId
          ? value
          : previous.winnerId;
      return {
        ...previous,
        [slot]: value,
        winnerId: nextWinner,
      };
    });
  };

  const updateDraftScore = (key: "playerOneScore" | "playerTwoScore", value: string) => {
    applyDraftChange(key, value);
  };

  const selectWinner = (winnerId: number) => {
    applyDraftChange("winnerId", winnerId);
  };

  const handleDelete = async (match: Match) => {
    const playerOne = playerIndex.get(match.playerIds[0])?.name ?? "Player A";
    const playerTwo = playerIndex.get(match.playerIds[1])?.name ?? "Player B";

    if (!ensureAllowed("match.delete")) {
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
      const response = await fetch(`${api}/matches/${match.id}`, {
        method: "DELETE",
        headers: authHeaders,
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "Could not delete match"));
      }

      // Focus moves to the row that takes its place (or the one above, at the end of the list).
      const index = filteredMatches.findIndex((item) => item.id === match.id);
      const neighbour = filteredMatches[index + 1] ?? filteredMatches[index - 1];
      setMatches((current) => current.filter((item) => item.id !== match.id));
      focusRow(neighbour?.id ?? null);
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
      return refuse("Pick two different players", "Both player slots must be filled before saving");
    }
    if (playerOneId === playerTwoId) {
      return refuse("Players must differ");
    }
    if (typeof winnerId !== "number" || ![playerOneId, playerTwoId].includes(winnerId)) {
      return refuse("Choose the winner", "Winner must be one of the selected players");
    }

    const playerOneScore = Number.parseInt(currentDraft.playerOneScore, 10);
    const playerTwoScore = Number.parseInt(currentDraft.playerTwoScore, 10);

    if (Number.isNaN(playerOneScore) || Number.isNaN(playerTwoScore)) {
      return refuse("Enter valid scores", "Scores must be whole numbers");
    }
    if (playerOneScore < 0 || playerTwoScore < 0) {
      return refuse("Scores cannot be negative");
    }
    if (playerOneScore === playerTwoScore) {
      return refuse("Matches cannot tie");
    }

    const winnerScore = winnerId === playerOneId ? playerOneScore : playerTwoScore;
    const loserScore = winnerId === playerOneId ? playerTwoScore : playerOneScore;
    const scoreError = validateScores(winnerScore, loserScore);
    if (scoreError) {
      return refuse(scoreError, scoreError === "Scores must be whole numbers." ? "Scores must be whole numbers" : undefined);
    }

    return {
      playerOneId,
      playerTwoId,
      winnerId,
      scores: [playerOneScore, playerTwoScore] as [number, number],
    } satisfies UpdateMatchRequest;
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>, match: Match) => {
    event.preventDefault();
    if (!draft) {
      return;
    }

    const payload = validateDraft(draft);
    if (!payload) {
      return;
    }

    if (!ensureAllowed("match.update")) {
      return;
    }

    setSavingMatchId(match.id);

    try {
      const response = await fetch(`${api}/matches/${match.id}`, {
        method: "PUT",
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
        throw new Error(await readErrorMessage(response, "Could not update match"));
      }

      const updatedMatch: Match = await response.json();
      setMatches((current) =>
        current.map((item) => (item.id === updatedMatch.id ? updatedMatch : item)),
      );

      const playerOne = playerIndex.get(updatedMatch.playerIds[0])?.name ?? "Player A";
      const playerTwo = playerIndex.get(updatedMatch.playerIds[1])?.name ?? "Player B";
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
      <p className="text-sm text-muted-foreground">
        No matches recorded yet.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <MatchHistoryFilters
        players={sortedPlayers}
        filterPlayerOneId={filterPlayerOneId}
        filterPlayerTwoId={filterPlayerTwoId}
        dayFilter={dayFilter}
        onFilterPlayerOneChange={setFilterPlayerOneId}
        onFilterPlayerTwoChange={setFilterPlayerTwoId}
        onDayFilterChange={setDayFilter}
        onClearFilters={() => {
          setFilterPlayerOneId("");
          setFilterPlayerTwoId("");
          setDayFilter("all");
        }}
        hasActiveFilters={hasActiveFilters}
      />

      {leaderboardTotalsVisible ? (
        <p className="text-sm text-muted-foreground">
          {filteredMatches.length} {filteredMatches.length === 1 ? "match" : "matches"} match the current filters.
        </p>
      ) : null}

      {filteredMatches.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No matches found for the selected players. Try updating the filters above.
        </p>
      ) : (
        <MatchHistoryList
          key={`${filterPlayerOneId}-${filterPlayerTwoId}-${dayFilter}`}
          matches={filteredMatches}
          playerIndex={playerIndex}
          sortedPlayers={sortedPlayers}
          editingMatchId={editingMatchId}
          savingMatchId={savingMatchId}
          deletingMatchId={deletingMatchId}
          draft={draft}
          onStartEditing={startEditing}
          onCancelEditing={cancelEditing}
          onSave={handleSave}
          onDelete={handleDelete}
          onUpdateDraftPlayer={updateDraftPlayer}
          onUpdateDraftScore={updateDraftScore}
          onSelectWinner={selectWinner}
        />
      )}
    </div>
  );
}
