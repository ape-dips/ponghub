"use client";

import type { FormEvent } from "react";
import type { MatchRecord, Player } from "@/lib/types";
import type { MatchDraft } from "./types";
import { formatDate } from "./utils";

type MatchHistoryListProps = {
  matches: MatchRecord[];
  playerIndex: Map<number, Player>;
  sortedPlayers: Player[];
  editingMatchId: number | null;
  savingMatchId: number | null;
  deletingMatchId: number | null;
  draft: MatchDraft | null;
  onStartEditing: (match: MatchRecord) => void;
  onCancelEditing: () => void;
  onSave: (event: FormEvent<HTMLFormElement>, match: MatchRecord) => void;
  onDelete: (match: MatchRecord) => void;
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
        const playerOne = playerIndex.get(match.players[0]);
        const playerTwo = playerIndex.get(match.players[1]);
        const winner = playerIndex.get(match.winner);
        const isEditing = editingMatchId === match.id;
        const isSaving = savingMatchId === match.id;
        const isDeleting = deletingMatchId === match.id;

        const listKey = `${match.id}-${match.recorded_at}`;

        if (isEditing && draft) {
          return (
            <li
              key={listKey}
              className="flex flex-col gap-5 rounded-2xl border border-zinc-200 bg-zinc-50 p-5 shadow-sm transition hover:border-zinc-400 hover:shadow-md"
            >
              <form className="space-y-5" onSubmit={(event) => onSave(event, match)}>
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
                      <span className="text-sm font-semibold text-zinc-700">Player Two</span>
                      <select
                        className="h-11 rounded-lg border border-zinc-300 bg-white px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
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
                  <p className="text-xs uppercase tracking-[0.3em] text-zinc-500">Scores</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-2">
                      <span className="text-xs font-semibold uppercase text-zinc-500">Player One points</span>
                      <input
                        type="number"
                        min={0}
                        className="h-11 rounded-lg border border-zinc-300 px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
                        value={draft.playerOneScore}
                        onChange={(event) => onUpdateDraftScore("playerOneScore", event.target.value)}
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
                        onChange={(event) => onUpdateDraftScore("playerTwoScore", event.target.value)}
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
                          onClick={() => onSelectWinner(player.id)}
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
                  <p className="text-xs text-zinc-500">Recorded on {formatDate(match.recorded_at)}</p>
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
                      onClick={onCancelEditing}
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
              <p className="text-xs text-zinc-500">{formatDate(match.recorded_at)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition disabled:cursor-not-allowed disabled:border-zinc-200 disabled:text-zinc-400 ${
                  editingMatchId !== null && editingMatchId !== match.id
                    ? "border-zinc-200 text-zinc-400"
                    : "border-zinc-300 text-zinc-700 hover:border-zinc-900 hover:text-zinc-900"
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
                    ? "border-rose-200 bg-rose-50 text-rose-500"
                    : "border-rose-200 text-rose-600 hover:border-rose-500 hover:text-rose-700"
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
            </div>
          </li>
        );
      })}
    </ul>
  );
}
