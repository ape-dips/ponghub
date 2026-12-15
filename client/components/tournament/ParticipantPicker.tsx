"use client";

import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { Player } from "@/lib/types";
import { listedPlayers } from "@/lib/listedPlayers";

type ParticipantPickerProps = {
  players: Player[];
  selectedIds: number[];
  rating: (player: Player) => number;
  onToggle: (playerId: number) => void;
};

/**
 * Search and tick players. The list has a fixed height and scrolls inside
 * itself, so it grows downwards and never shrinks its rows, however many are
 * picked or whatever else the dialog shows (#222).
 */
export function ParticipantPicker({ players, selectedIds, rating, onToggle }: ParticipantPickerProps) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Hidden players (their account left the league, #332) can't enter.
    return listedPlayers(players)
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
      .filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [players, query]);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor="tournament-player-filter" className="text-sm font-medium text-foreground">
          Players
        </label>
        <span className="font-stats text-xs text-muted-foreground">{`${selectedIds.length} selected`}</span>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          id="tournament-player-filter"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search player…"
          className="pl-9"
        />
      </div>
      <div
        role="group"
        aria-label="Players"
        className="h-72 overflow-y-auto overscroll-contain rounded-lg border border-border bg-background/40 md:h-80"
      >
        {shown.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">{players.length === 0 ? "No players yet." : "No players match."}</p>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((player) => {
              const selected = selectedIds.includes(player.id);
              return (
                <li key={player.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={selected}
                    onClick={() => onToggle(player.id)}
                    className={`flex h-14 w-full items-center gap-3 px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:h-12 ${
                      selected ? "bg-primary/15" : "hover:bg-muted"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex size-5 shrink-0 items-center justify-center rounded border ${
                        selected ? "border-primary bg-primary text-primary-foreground" : "border-input"
                      }`}
                    >
                      {selected && <Check className="size-3.5" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-base text-foreground lg:text-sm" title={player.name}>
                      {player.name}
                    </span>
                    <span className="shrink-0 font-stats text-sm text-muted-foreground">
                      {rating(player)} <span className="text-xs">ELO</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
