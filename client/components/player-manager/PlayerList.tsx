"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Player } from "@/lib/types";
import { useLeagueHref } from "@/components/league/useLeague";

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

/**
 * The roster: one 56px row per player, the name linking to their Insights and
 * one Edit button. Rename and Delete live in the edit state, so a row never
 * shows more than one action. Escape cancels the edit, and focus goes back to
 * the row's Edit button, or after a delete to the next player
 * (docs/design-principles.md, Keyboard 3 and 4).
 */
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
  const toHref = useLeagueHref();
  const editButtons = useRef(new Map<number, HTMLButtonElement>());
  const nameLinks = useRef(new Map<number, HTMLAnchorElement>());
  const lastEdited = useRef<{ id: number; index: number } | null>(null);

  // When the edit form closes it takes the focus with it: give it back.
  useEffect(() => {
    if (editingPlayerId !== null) {
      lastEdited.current = { id: editingPlayerId, index: players.findIndex((p) => p.id === editingPlayerId) };
      return;
    }
    const last = lastEdited.current;
    lastEdited.current = null;
    if (!last) return;
    const button = editButtons.current.get(last.id);
    if (button) {
      button.focus();
      return;
    }
    const next = players[last.index] ?? players[last.index - 1];
    if (next) nameLinks.current.get(next.id)?.focus();
  }, [editingPlayerId, players]);

  if (players.length === 0) {
    return <p className="text-sm text-muted-foreground">No players yet.</p>;
  }

  return (
    <ul
      aria-label="Roster"
      className="-mx-4 divide-y divide-border border-y border-border sm:mx-0 md:rounded-2xl md:border md:bg-card"
    >
      {players.map((player) => {
        const isSaving = savingPlayerId === player.id;
        const isDeleting = deletingPlayerId === player.id;

        if (editingPlayerId === player.id) {
          return (
            <li key={player.id} className="bg-muted/30 px-4 py-3">
              <form
                onSubmit={onSubmitEdit}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    onCancelEditing();
                  }
                }}
                className="flex flex-col gap-2 sm:flex-row sm:items-center"
                aria-label={`Edit ${player.name}`}
              >
                <input
                  type="text"
                  value={editingName}
                  onChange={(event) => onEditingNameChange(event.target.value)}
                  className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base text-foreground shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring lg:h-10"
                  aria-label="Player name"
                  autoFocus
                />
                {/* Delete comes last and set apart, so it isn't the next Tab stop after the field.
                    Nothing here disables itself while busy, or focus would fall to the page (#298);
                    PlayerManager ignores a second press instead. */}
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" className="h-11 flex-1 sm:flex-none lg:h-10" onClick={onCancelEditing}>
                    Cancel
                  </Button>
                  <Button type="submit" className="h-11 flex-1 sm:flex-none lg:h-10">
                    {isSaving ? "Saving…" : "Save"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="ml-2 size-11 shrink-0 border-loss/40 p-0 text-loss hover:border-loss lg:size-10"
                    onClick={() => onDelete(player.id)}
                    aria-label={`Delete ${player.name}`}
                    title={isDeleting ? "Deleting…" : "Delete player"}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </form>
            </li>
          );
        }

        return (
          <li key={player.id} className="flex min-h-14 items-center gap-2 py-2 pl-4 pr-2 lg:min-h-12 lg:py-1">
            <Link
              ref={(element) => {
                if (element) nameLinks.current.set(player.id, element);
                return () => {
                  nameLinks.current.delete(player.id);
                };
              }}
              href={toHref(`/players/insights?player=${player.id}`)}
              title={player.name}
              className="min-w-0 flex-1 truncate rounded-sm py-2 text-base font-semibold text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {player.name}
            </Link>
            <button
              ref={(element) => {
                if (element) editButtons.current.set(player.id, element);
                return () => {
                  editButtons.current.delete(player.id);
                };
              }}
              type="button"
              onClick={() => onStartEditing(player)}
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:size-9"
              aria-label={`Edit ${player.name}`}
              title="Edit"
            >
              <Pencil className="size-4" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
