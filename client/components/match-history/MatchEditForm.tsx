"use client";

import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/dates";
import type { Match, Player } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { MatchDraft } from "./types";

type Slot = { label: string; playerKey: "playerOneId" | "playerTwoId"; scoreKey: "playerOneScore" | "playerTwoScore" };

const SLOTS: Slot[] = [
  { label: "Player one", playerKey: "playerOneId", scoreKey: "playerOneScore" },
  { label: "Player two", playerKey: "playerTwoId", scoreKey: "playerTwoScore" },
];

const FIELD =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 lg:h-10 lg:text-sm";

type MatchEditFormProps = {
  match: Match;
  draft: MatchDraft;
  playerIndex: Map<number, Player>;
  sortedPlayers: Player[];
  isSaving: boolean;
  onSave: (event: FormEvent<HTMLFormElement>, match: Match) => void;
  onCancel: () => void;
  onUpdatePlayer: (slot: "playerOneId" | "playerTwoId", value: number | "") => void;
  onUpdateScore: (key: "playerOneScore" | "playerTwoScore", value: string) => void;
  onSelectWinner: (winnerId: number) => void;
};

/** The inline editor a history row turns into. Escape cancels it, like closing a dialog. */
export default function MatchEditForm({
  match,
  draft,
  playerIndex,
  sortedPlayers,
  isSaving,
  onSave,
  onCancel,
  onUpdatePlayer,
  onUpdateScore,
  onSelectWinner,
}: MatchEditFormProps) {
  return (
    <form
      className="space-y-4 py-4"
      onSubmit={(event) => onSave(event, match)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || isSaving) return;
        event.preventDefault();
        onCancel();
      }}
      aria-label="Edit match"
    >
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
        {SLOTS.map((slot, index) => {
          const otherId = draft[SLOTS[1 - index].playerKey];
          return (
            <div key={slot.playerKey} className="flex items-end gap-2">
              <label className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-sm text-muted-foreground">{slot.label}</span>
                <select
                  className={cn(FIELD, "truncate")}
                  value={draft[slot.playerKey] === "" ? "" : String(draft[slot.playerKey])}
                  onChange={(event) => onUpdatePlayer(slot.playerKey, event.target.value === "" ? "" : Number(event.target.value))}
                  disabled={isSaving}
                  autoFocus={index === 0}
                >
                  <option value="">Select player</option>
                  {sortedPlayers.map((player) => (
                    <option key={player.id} value={player.id} disabled={player.id === otherId}>
                      {player.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex w-20 shrink-0 flex-col gap-1.5">
                <span className="text-sm text-muted-foreground">Points</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  className={cn(FIELD, "text-center font-stats")}
                  value={draft[slot.scoreKey]}
                  onChange={(event) => onUpdateScore(slot.scoreKey, event.target.value)}
                  disabled={isSaving}
                  aria-label={`${slot.label} points`}
                />
              </label>
            </div>
          );
        })}
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-sm text-muted-foreground">Winner</legend>
        <div className="grid grid-cols-2 gap-2">
          {SLOTS.map((slot) => {
            const playerId = draft[slot.playerKey];
            const player = typeof playerId === "number" ? playerIndex.get(playerId) : undefined;
            if (!player) {
              return (
                <p key={slot.playerKey} className="flex min-h-11 items-center rounded-lg border border-dashed border-border px-3 text-sm text-muted-foreground">
                  Pick {slot.label.toLowerCase()}
                </p>
              );
            }
            const isActive = draft.winnerId === player.id;
            return (
              <button
                key={slot.playerKey}
                type="button"
                aria-pressed={isActive}
                title={player.name}
                className={cn(
                  "flex min-h-11 min-w-0 flex-col items-start justify-center rounded-lg border px-3 py-1.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50",
                  isActive ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-ring",
                )}
                onClick={() => onSelectWinner(player.id)}
                disabled={isSaving}
              >
                <span className={cn("text-xs", isActive ? "text-primary-foreground" : "text-muted-foreground")}>{slot.label}</span>{" "}
                <span className="w-full truncate text-base font-semibold lg:text-sm">{player.name}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Recorded <time dateTime={match.recordedAt}>{formatDateTime(match.recordedAt)}</time>
        </p>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button type="button" variant="outline" className="h-11 lg:h-10" onClick={onCancel} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" className="h-11 lg:h-10" disabled={isSaving}>
            {isSaving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </form>
  );
}
