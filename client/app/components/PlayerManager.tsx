"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { API_BASE_URL } from "@/lib/config";
import type { Player } from "@/lib/types";
import { AUTH_HEADER_NAME, useAuth } from "@/app/components/auth/AuthContext";

type PlayerManagerProps = {
  initialPlayers: Player[];
};

function sortPlayersByName(players: Player[]): Player[] {
  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
  return [...players].sort((a, b) => collator.compare(a.name, b.name));
}

export default function PlayerManager({ initialPlayers }: PlayerManagerProps) {
  const [players, setPlayers] = useState<Player[]>(sortPlayersByName(initialPlayers));
  const [newPlayerName, setNewPlayerName] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [savingPlayerId, setSavingPlayerId] = useState<number | null>(null);
  const [deletingPlayerId, setDeletingPlayerId] = useState<number | null>(null);
  const { token, openLogin, logout, isAuthEnabled } = useAuth();

  const ensureAuthenticated = (message: string): boolean => {
    if (!isAuthEnabled) {
      return true;
    }
    if (!token) {
      toast.info(message, { className: "text-base", duration: 2500 });
      openLogin();
      return false;
    }
    return true;
  };

  const authPrompt = "Sign in to manage players";

  const handleAddPlayer = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newPlayerName.trim();
    if (!trimmed) {
      toast.error("Enter a name before adding");
      return;
    }

    if (!ensureAuthenticated(authPrompt)) {
      return;
    }

    setIsAdding(true);

    try {
      const response = await fetch(`${API_BASE_URL}/players`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { [AUTH_HEADER_NAME]: token } : {}),
        },
        body: JSON.stringify({ name: trimmed }),
      });

      if (response.status === 401) {
        logout({ promptLogin: true });
        throw new Error(authPrompt);
      }

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to add player");
      }

      const player: Player = await response.json();
      setPlayers((prev) => sortPlayersByName([...prev, player]));
      setNewPlayerName("");
      toast.success(`Added ${player.name}`, { className: "text-base", duration: 2500 });
    } catch (error) {
      toast.error("Could not add player", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
        duration: 2500,
      });
    } finally {
      setIsAdding(false);
    }
  };

  const startEditing = (player: Player) => {
    setEditingPlayerId(player.id);
    setEditingName(player.name);
  };

  const cancelEditing = () => {
    setEditingPlayerId(null);
    setEditingName("");
  };

  const handleUpdatePlayer = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingPlayerId === null) {
      return;
    }

    const trimmed = editingName.trim();
    if (!trimmed) {
      toast.error("Name cannot be empty");
      return;
    }

    if (!ensureAuthenticated(authPrompt)) {
      return;
    }

    setSavingPlayerId(editingPlayerId);

    try {
      const response = await fetch(`${API_BASE_URL}/players/${editingPlayerId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { [AUTH_HEADER_NAME]: token } : {}),
        },
        body: JSON.stringify({ name: trimmed }),
      });

      if (response.status === 401) {
        logout({ promptLogin: true });
        throw new Error(authPrompt);
      }

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to update player");
      }

      const updatedPlayer: Player = await response.json();
      setPlayers((prev) =>
        sortPlayersByName(prev.map((player) => (player.id === updatedPlayer.id ? updatedPlayer : player))),
      );
      toast.success(`Renamed to ${updatedPlayer.name}`, { className: "text-base", duration: 2500 });
      cancelEditing();
    } catch (error) {
      toast.error("Could not update player", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
        duration: 2500,
      });
    } finally {
      setSavingPlayerId(null);
    }
  };

  const handleDeletePlayer = async (playerId: number) => {
    const player = players.find((item) => item.id === playerId);
    if (!player) {
      return;
    }

    if (!ensureAuthenticated(authPrompt)) {
      return;
    }

    setDeletingPlayerId(playerId);

    try {
      const response = await fetch(`${API_BASE_URL}/players/${playerId}`, {
        method: "DELETE",
        headers: token ? { [AUTH_HEADER_NAME]: token } : {},
      });

      if (response.status === 401) {
        logout({ promptLogin: true });
        throw new Error(authPrompt);
      }
      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to delete player");
      }

      setPlayers((prev) => prev.filter((item) => item.id !== playerId));
      toast.success(`Removed ${player.name}`, { className: "text-base", duration: 2500 });
    } catch (error) {
      toast.error("Could not delete player", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
        duration: 2500,
      });
    } finally {
      setDeletingPlayerId(null);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAddPlayer}
        className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:gap-4"
      >
        <div className="flex-1">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-zinc-700">Add a new player</span>
            <input
              type="text"
              value={newPlayerName}
              onChange={(event) => setNewPlayerName(event.target.value)}
              placeholder="Player name"
              className="h-11 rounded-lg border border-zinc-300 px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
            />
          </label>
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center rounded-full bg-zinc-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
          disabled={isAdding}
        >
          {isAdding ? "Adding…" : "Add player"}
        </button>
      </form>

      <ul className="space-y-4">
        {players.map((player) => {
          const isEditing = editingPlayerId === player.id;
          const isSaving = savingPlayerId === player.id;
          const isDeleting = deletingPlayerId === player.id;

          return (
            <li
              key={player.id}
              className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm transition hover:border-zinc-400 hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
            >
              {isEditing ? (
                <form onSubmit={handleUpdatePlayer} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                  <input type="hidden" value={player.id} />
                  <input
                    type="text"
                    value={editingName}
                    onChange={(event) => setEditingName(event.target.value)}
                    className="h-11 flex-1 rounded-lg border border-zinc-300 px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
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
                      onClick={cancelEditing}
                      className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <Link
                      href={`/players/stats?player=${player.id}`}
                      className="text-lg font-semibold text-zinc-900 underline-offset-4 hover:underline"
                    >
                      {player.name}
                    </Link>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEditing(player)}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-300 text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900"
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
                      onClick={() => handleDeletePlayer(player.id)}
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
    </div>
  );
}
