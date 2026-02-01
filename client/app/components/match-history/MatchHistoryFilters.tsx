"use client";

import PlayerSearchSelect from "@/app/components/PlayerSearchSelect";
import type { Player } from "@/lib/types";
import type { DayFilterValue } from "./types";
import { DAY_FILTER_OPTIONS } from "./utils";

type MatchHistoryFiltersProps = {
  players: Player[];
  filterPlayerOneId: number | "";
  filterPlayerTwoId: number | "";
  dayFilter: DayFilterValue;
  onFilterPlayerOneChange: (value: number | "") => void;
  onFilterPlayerTwoChange: (value: number | "") => void;
  onDayFilterChange: (value: DayFilterValue) => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
};

export default function MatchHistoryFilters({
  players,
  filterPlayerOneId,
  filterPlayerTwoId,
  dayFilter,
  onFilterPlayerOneChange,
  onFilterPlayerTwoChange,
  onDayFilterChange,
  onClearFilters,
  hasActiveFilters,
}: MatchHistoryFiltersProps) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="grid gap-4 sm:flex sm:flex-wrap sm:gap-6">
        <label className="flex min-w-48 flex-col gap-2 text-sm">
          <span className="text-xs font-semibold uppercase text-zinc-500">Filter player</span>
          <PlayerSearchSelect
            players={players}
            value={filterPlayerOneId}
            onChange={(nextValue) => {
              onFilterPlayerOneChange(nextValue);
              if (
                typeof nextValue === "number" &&
                typeof filterPlayerTwoId === "number" &&
                filterPlayerTwoId === nextValue
              ) {
                onFilterPlayerTwoChange("");
              }
            }}
            placeholder="Any player"
            allowEmptyOption
            emptyOptionLabel="Any player"
            excludedIds={typeof filterPlayerTwoId === "number" ? [filterPlayerTwoId] : []}
          />
        </label>

        <label className="flex min-w-48 flex-col gap-2 text-sm">
          <span className="text-xs font-semibold uppercase text-zinc-500">And opponent</span>
          <PlayerSearchSelect
            players={players}
            value={filterPlayerTwoId}
            onChange={(nextValue) => {
              onFilterPlayerTwoChange(nextValue);
              if (
                typeof nextValue === "number" &&
                typeof filterPlayerOneId === "number" &&
                filterPlayerOneId === nextValue
              ) {
                onFilterPlayerOneChange("");
              }
            }}
            placeholder="Any player"
            allowEmptyOption
            emptyOptionLabel="Any player"
            excludedIds={typeof filterPlayerOneId === "number" ? [filterPlayerOneId] : []}
          />
        </label>

        <label className="flex min-w-48 flex-col gap-2 text-sm">
          <span className="text-xs font-semibold uppercase text-zinc-500">Day filter</span>
          <select
            className="h-11 rounded-lg border border-zinc-300 bg-white px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
            value={dayFilter}
            onChange={(event) => onDayFilterChange(event.target.value as DayFilterValue)}
          >
            {DAY_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <button
        type="button"
        className="inline-flex items-center justify-center rounded-full border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:text-zinc-400"
        onClick={onClearFilters}
        disabled={!hasActiveFilters}
      >
        Clear filters
      </button>
    </div>
  );
}
