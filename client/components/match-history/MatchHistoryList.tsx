"use client";

import type { FormEvent } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import type { Match, Player } from "@/lib/types";
import type { MatchDraft } from "./types";
import { formatDate } from "./utils";

type MatchHistoryListProps = {
  matches: Match[];
  playerIndex: Map<number, Player>;
  sortedPlayers: Player[];
  editingMatchId: number | null;
  savingMatchId: number | null;
  deletingMatchId: number | null;
  draft: MatchDraft | null;
  onStartEditing: (match: Match) => void;
  onCancelEditing: () => void;
  onSave: (event: FormEvent<HTMLFormElement>, match: Match) => void;
  onDelete: (match: Match) => void;
  onUpdateDraftPlayer: (slot: "playerOneId" | "playerTwoId", value: number | "") => void;
  onUpdateDraftScore: (key: "playerOneScore" | "playerTwoScore", value: string) => void;
  onSelectWinner: (winnerId: number) => void;
};

export default function MatchHistoryList({
  matches,
  playerIndex,
  sortedPlayers,
  editingMatchId,
  savingMatchId,
  deletingMatchId,
  draft,
  onStartEditing,
  onCancelEditing,
  onSave,
  onDelete,
  onUpdateDraftPlayer,
  onUpdateDraftScore,
  onSelectWinner,
}: MatchHistoryListProps) {
  return (
    <ul className="space-y-4">
      {matches.map((match) => {
        const playerOne = playerIndex.get(match.playerIds[0]);
        const playerTwo = playerIndex.get(match.playerIds[1]);
        const winner = playerIndex.get(match.winnerId);
        const isEditing = editingMatchId === match.id;
        const isSaving = savingMatchId === match.id;
        const isDeleting = deletingMatchId === match.id;

        const listKey = `${match.id}-${match.recordedAt}`;

        if (isEditing && draft) {
          return (
            <li
              key={listKey}
              className="flex flex-col gap-5 rounded-2xl border border-border bg-muted/30 p-5 shadow-sm transition hover:border-border hover:shadow-md"
            >
              <form className="space-y-5" onSubmit={(event) => onSave(event, match)}>
                <div className="space-y-2">
                  <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Players</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-2">
                      <span className="text-sm font-semibold text-muted-foreground">Player One</span>
                      <select
                        className="h-11 rounded-lg border border-border bg-card px-4 text-sm text-foreground shadow-sm focus:border-ring focus:outline-none"
                        value={draft.playerOneId === "" ? "" : String(draft.playerOneId)}
                        onChange={(event) => {
                          const nextValue = event.target.value === "" ? "" : Number(event.target.value);
                          onUpdateDraftPlayer("playerOneId", nextValue);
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
                      <span className="text-sm font-semibold text-muted-foreground">Player Two</span>
                      <select
                        className="h-11 rounded-lg border border-border bg-card px-4 text-sm text-foreground shadow-sm focus:border-ring focus:outline-none"
                        value={draft.playerTwoId === "" ? "" : String(draft.playerTwoId)}
                        onChange={(event) => {
                          const nextValue = event.target.value === "" ? "" : Number(event.target.value);
                          onUpdateDraftPlayer("playerTwoId", nextValue);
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
                  <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Scores</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">Player One points</span>
                      <input
                        type="number"
                        min={0}
                        className="h-11 rounded-lg border border-border px-4 text-sm text-foreground shadow-sm focus:border-ring focus:outline-none"
                        value={draft.playerOneScore}
                        onChange={(event) => onUpdateDraftScore("playerOneScore", event.target.value)}
                        disabled={isSaving}
                      />
                    </label>
                    <label className="flex flex-col gap-2">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">Player Two points</span>
                      <input
                        type="number"
                        min={0}
                        className="h-11 rounded-lg border border-border px-4 text-sm text-foreground shadow-sm focus:border-ring focus:outline-none"
                        value={draft.playerTwoScore}
                        onChange={(event) => onUpdateDraftScore("playerTwoScore", event.target.value)}
                        disabled={isSaving}
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Winner</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[draft.playerOneId, draft.playerTwoId].map((playerId, index) => {
                      if (typeof playerId !== "number") {
                        return (
                          <div
                            key={index}
                            className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground"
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
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-foreground hover:border-ring"
                          }`}
                          onClick={() => onSelectWinner(player.id)}
                          disabled={isSaving}
                        >
                          <p className={`text-xs uppercase ${isActive ? "text-primary-foreground" : "text-muted-foreground"}`}>{label}</p>
                          <p className="text-base font-semibold">{player.name}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-muted-foreground">Recorded on {formatDate(match.recordedAt)}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={isSaving}
                    >
                      {isSaving ? "Saving…" : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={onCancelEditing}
                      className="rounded-full border border-border px-4 py-2 text-sm font-semibold text-muted-foreground transition hover:border-ring hover:text-foreground"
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
            className="flex flex-col gap-4 rounded-2xl border border-border bg-muted/30 p-4 shadow-sm transition hover:border-border hover:shadow-md sm:flex-row sm:items-center sm:justify-between sm:gap-6"
          >
            <div className="space-y-1">
              <p className="text-lg font-semibold text-foreground">
                {playerOne?.name ?? "Unknown"} {match.scores[0]}-{match.scores[1]} {playerTwo?.name ?? "Unknown"}
              </p>
              <p className="text-sm text-muted-foreground">
                Winner: <span className="font-medium">{winner?.name ?? "Unknown"}</span>
              </p>
              <p className="text-xs text-muted-foreground">{formatDate(match.recordedAt)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition disabled:cursor-not-allowed disabled:border-border disabled:text-muted-foreground ${
                  editingMatchId !== null && editingMatchId !== match.id
                    ? "border-border text-muted-foreground"
                    : "border-border text-muted-foreground hover:border-ring hover:text-foreground"
                }`}
                onClick={() => onStartEditing(match)}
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
                    ? "border-loss/40 bg-loss/10 text-loss"
                    : "border-loss/40 text-loss hover:border-loss"
                }`}
                onClick={() => onDelete(match)}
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
              <Link
                href={`/match?p1=${match.playerIds[0]}&p2=${match.playerIds[1]}`}
                className="flex h-10 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-semibold text-muted-foreground transition hover:border-ring hover:text-foreground"
                aria-label={`Rematch ${playerOne?.name ?? 'Player 1'} vs ${playerTwo?.name ?? 'Player 2'}`}
                onClick={(e) => e.stopPropagation()}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>Rematch</span>
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
