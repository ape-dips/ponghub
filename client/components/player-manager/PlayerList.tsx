"use client";

import Link from "next/link";
import type { Player } from "@/lib/types";

type PlayerListProps = {
  players: Player[];
  editingPlayerId: number | null;
  editingName: string;
  savingPlayerId: number | null;
  deletingPlayerId: number | null;
  onEditingNameChange: (value: string) => void;
  onSubmitEdit: (event: React.FormEvent<HTMLFormElement>) => void;
  onStartEditing: (player: Player) => void;
  onCancelEditing: () => void;
  onDelete: (playerId: number) => void;
};

export default function PlayerList({
  players,
  editingPlayerId,
  editingName,
  savingPlayerId,
  deletingPlayerId,
  onEditingNameChange,
  onSubmitEdit,
  onStartEditing,
  onCancelEditing,
  onDelete,
}: PlayerListProps) {
  return (
    <ul className="space-y-4">
      {players.map((player) => {
        const isEditing = editingPlayerId === player.id;
        const isSaving = savingPlayerId === player.id;
        const isDeleting = deletingPlayerId === player.id;

        return (
          <li
            key={player.id}
            className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:border-border hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
          >
            {isEditing ? (
              <form onSubmit={onSubmitEdit} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                <input type="hidden" value={player.id} />
                <input
                  type="text"
                  value={editingName}
                  onChange={(event) => onEditingNameChange(event.target.value)}
                  className="h-11 flex-1 rounded-lg border border-border px-4 text-base text-foreground shadow-sm focus:border-ring focus:outline-none"
                  autoFocus
                />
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
                    className="rounded-full border border-border px-4 py-2 text-sm font-semibold text-muted-foreground transition hover:border-ring hover:text-foreground"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Link
                    href={`/players/insights?player=${player.id}`}
                    className="text-lg font-semibold text-foreground underline-offset-4 hover:underline"
                  >
                    {player.name}
                  </Link>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onStartEditing(player)}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:border-ring hover:text-foreground"
                    aria-label={`Edit ${player.name}`}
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
                    onClick={() => onDelete(player.id)}
                    className={`flex h-10 w-10 items-center justify-center rounded-full border transition disabled:cursor-not-allowed ${
                      isDeleting
                        ? "border-rose-200 bg-rose-50 text-rose-500"
                        : "border-rose-200 text-rose-600 hover:border-rose-500 hover:text-rose-700"
                    }`}
                    aria-label={`Delete ${player.name}`}
                    disabled={isDeleting}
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
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
