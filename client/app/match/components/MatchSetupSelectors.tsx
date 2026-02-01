"use client";

import type { Player } from "@/lib/types";

type MatchSetupSelectorsProps = {
  players: Player[];
  playerOneId: number | "";
  playerTwoId: number | "";
  hasEnoughPlayers: boolean;
  canStartMatch: boolean;
  onPlayerOneChange: (value: number | "") => void;
  onPlayerTwoChange: (value: number | "") => void;
};

export default function MatchSetupSelectors({
  players,
  playerOneId,
  playerTwoId,
  hasEnoughPlayers,
  canStartMatch,
  onPlayerOneChange,
  onPlayerTwoChange,
}: MatchSetupSelectorsProps) {
  return (
    <>
      <section className="grid gap-6 md:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-zinc-700">Player One</span>
          <select
            className="h-12 rounded-lg border border-zinc-300 bg-white px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
            value={playerOneId}
            disabled={!hasEnoughPlayers}
            onChange={(event) => {
              const value = event.target.value;
              onPlayerOneChange(value === "" ? "" : Number(value));
            }}
          >
            <option value="">Select player</option>
            {players.map((player) => (
              <option key={player.id} value={player.id}>
                {player.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-zinc-700">Player Two</span>
          <select
            className="h-12 rounded-lg border border-zinc-300 bg-white px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
            value={playerTwoId}
            disabled={!hasEnoughPlayers}
            onChange={(event) => {
              const value = event.target.value;
              onPlayerTwoChange(value === "" ? "" : Number(value));
            }}
          >
            <option value="">Select player</option>
            {players.map((player) => (
              <option
                key={player.id}
                value={player.id}
                disabled={player.id === playerOneId}
              >
                {player.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      {!hasEnoughPlayers && (
        <p className="text-sm text-amber-600">
          Add at least two players to the backend to spin up matches.
        </p>
      )}

      {hasEnoughPlayers && !canStartMatch && (
        <p className="text-sm text-amber-600">
          Pick two different players to unlock the start button.
        </p>
      )}
    </>
  );
}
