"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useLeagueApi } from "@/components/league/useLeague";
import type { Player } from "@/lib/types";
import { useAuthGate } from "@/components/auth/useAuthGate";
import PlayerAddForm from "@/components/player-manager/PlayerAddForm";
import PlayerList from "@/components/player-manager/PlayerList";
import { readErrorMessage } from "@/lib/responseError";

type PlayerManagerProps = {
  initialPlayers: Player[];
};

function sortPlayersByName(players: Player[]): Player[] {
  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
  return [...players].sort((a, b) => collator.compare(a.name, b.name));
}

export default function PlayerManager({ initialPlayers }: PlayerManagerProps) {
  const api = useLeagueApi();
  const [players, setPlayers] = useState<Player[]>(sortPlayersByName(initialPlayers));
  const [newPlayerName, setNewPlayerName] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [savingPlayerId, setSavingPlayerId] = useState<number | null>(null);
  const [deletingPlayerId, setDeletingPlayerId] = useState<number | null>(null);
  const authPrompt = "Sign in to manage players";
  const { ensureAllowed, authHeaders, handleUnauthorized } = useAuthGate(authPrompt);

  const handleAddPlayer = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isAdding) return;
    const trimmed = newPlayerName.trim();
    if (!trimmed) {
      toast.error("Enter a name before adding");
      return;
    }

    if (!ensureAllowed("player.create", authPrompt)) {
      return;
    }

    setIsAdding(true);

    try {
      const response = await fetch(`${api}/players`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ name: trimmed }),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "Could not add player"));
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
    if (editingPlayerId === null || savingPlayerId !== null) {
      return;
    }

    const trimmed = editingName.trim();
    if (!trimmed) {
      toast.error("Name cannot be empty");
      return;
    }

    if (!ensureAllowed("player.update", authPrompt)) {
      return;
    }

    setSavingPlayerId(editingPlayerId);

    try {
      const response = await fetch(`${api}/players/${editingPlayerId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ name: trimmed }),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "Could not update player"));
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
    if (!player || deletingPlayerId !== null) {
      return;
    }

    if (!ensureAllowed("player.delete", authPrompt)) {
      return;
    }

    setDeletingPlayerId(playerId);

    try {
      const response = await fetch(`${api}/players/${playerId}`, {
        method: "DELETE",
        headers: authHeaders,
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        throw new Error(await readErrorMessage(response, "Could not delete player"));
      }

      setPlayers((prev) => prev.filter((item) => item.id !== playerId));
      // Closing the edit lets PlayerList move focus to the next player.
      cancelEditing();
      toast.success(`Deleted ${player.name}`, { className: "text-base", duration: 2500 });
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
    <div className="space-y-4">
      <PlayerAddForm
        value={newPlayerName}
        onChange={setNewPlayerName}
        onSubmit={handleAddPlayer}
        isAdding={isAdding}
      />

      <PlayerList
        players={players}
        editingPlayerId={editingPlayerId}
        editingName={editingName}
        savingPlayerId={savingPlayerId}
        deletingPlayerId={deletingPlayerId}
        onEditingNameChange={setEditingName}
        onSubmitEdit={handleUpdatePlayer}
        onStartEditing={startEditing}
        onCancelEditing={cancelEditing}
        onDelete={handleDeletePlayer}
      />
    </div>
  );
}
