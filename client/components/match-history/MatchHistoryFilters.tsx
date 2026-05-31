"use client";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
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
    <div className="sticky top-16 z-10 flex flex-col gap-4 rounded-2xl border border-border bg-muted/30 p-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="grid gap-4 sm:flex sm:flex-wrap sm:gap-6">
        <label className="flex min-w-48 flex-col gap-2 text-sm">
          <span className="text-xs font-semibold uppercase text-muted-foreground">Filter player</span>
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
          <span className="text-xs font-semibold uppercase text-muted-foreground">And opponent</span>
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
          <span className="text-xs font-semibold uppercase text-muted-foreground">Day filter</span>
          <Select value={dayFilter} onValueChange={onDayFilterChange}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DAY_FILTER_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      </div>

      <Button
        variant="outline"
        onClick={onClearFilters}
        disabled={!hasActiveFilters}
      >
        Clear filters
      </Button>
    </div>
  );
}
