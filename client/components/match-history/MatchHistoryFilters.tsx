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

/**
 * One compact bar: player and opponent side by side, then day and Clear.
 * Two rows on a phone, one from `sm`. The controls carry their own labels
 * (aria-label and the "Any …" placeholder), so the bar has no label row.
 */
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
  // Picking the player already chosen in the other slot moves it here.
  const pick = (value: number | "", set: (v: number | "") => void, otherId: number | "", clearOther: (v: "") => void) => {
    set(value);
    if (typeof value === "number" && value === otherId) clearOther("");
  };

  return (
    <div
      role="search"
      aria-label="Filter matches"
      className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem_auto] sm:gap-3"
    >
      <PlayerSearchSelect
        players={players}
        value={filterPlayerOneId}
        onChange={(value) => pick(value, onFilterPlayerOneChange, filterPlayerTwoId, onFilterPlayerTwoChange)}
        ariaLabel="Player"
        placeholder="Any player"
        allowEmptyOption
        emptyOptionLabel="Any player"
        excludedIds={typeof filterPlayerTwoId === "number" ? [filterPlayerTwoId] : []}
      />
      <PlayerSearchSelect
        players={players}
        value={filterPlayerTwoId}
        onChange={(value) => pick(value, onFilterPlayerTwoChange, filterPlayerOneId, onFilterPlayerOneChange)}
        ariaLabel="Opponent"
        placeholder="Any opponent"
        allowEmptyOption
        emptyOptionLabel="Any opponent"
        excludedIds={typeof filterPlayerOneId === "number" ? [filterPlayerOneId] : []}
      />
      <Select value={dayFilter} onValueChange={onDayFilterChange}>
        <SelectTrigger aria-label="Day" className="h-12 px-3 lg:h-11">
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
      <Button variant="outline" className="h-12 lg:h-11" onClick={onClearFilters} disabled={!hasActiveFilters}>
        Clear filters
      </Button>
    </div>
  );
}
