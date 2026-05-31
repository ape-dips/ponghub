"use client";

import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import type { Player } from "@/lib/types";

type ParticipantSelectorsProps = {
  players: Player[];
  playerOneId: number | "";
  playerTwoId: number | "";
  onPlayerOneChange: (value: number | "") => void;
  onPlayerTwoChange: (value: number | "") => void;
};

export default function ParticipantSelectors({
  players,
  playerOneId,
  playerTwoId,
  onPlayerOneChange,
  onPlayerTwoChange,
}: ParticipantSelectorsProps) {
  return (
    <div className="space-y-3" data-name="participants-section">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        Match participants
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-muted-foreground">Player One</span>
          <PlayerSearchSelect
            players={players}
            value={playerOneId}
            onChange={onPlayerOneChange}
            placeholder="Search player…"
            allowEmptyOption
            emptyOptionLabel="Clear selection"
            excludedIds={typeof playerTwoId === "number" ? [playerTwoId] : []}
          />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-muted-foreground">Player Two</span>
          <PlayerSearchSelect
            players={players}
            value={playerTwoId}
            onChange={onPlayerTwoChange}
            placeholder="Search player…"
            allowEmptyOption
            emptyOptionLabel="Clear selection"
            excludedIds={typeof playerOneId === "number" ? [playerOneId] : []}
          />
        </label>
      </div>
    </div>
  );
}
