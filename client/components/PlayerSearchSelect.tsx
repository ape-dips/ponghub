"use client";

import { forwardRef, useMemo } from "react";
import type { Player } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

type PlayerSearchSelectProps = {
  players: Player[];
  value: number | "";
  onChange: (value: number | "") => void;
  placeholder?: string;
  disabled?: boolean;
  allowEmptyOption?: boolean;
  emptyOptionLabel?: string;
  excludedIds?: number[];
  /** Players listed first, in this order, marked "Recent". The rest follow alphabetically. */
  recentIds?: number[];
  autoFocus?: boolean;
  /** Accessible name, for call sites without an associated <label> */
  ariaLabel?: string;
  /** Ids of help or error text for the field. */
  ariaDescribedBy?: string;
  className?: string;
};

type PlayerOption = {
  id: number | "";
  label: string;
  displayLabel: string;
  recent?: boolean;
};

const NO_IDS: number[] = [];

const PlayerSearchSelect = forwardRef<HTMLInputElement, PlayerSearchSelectProps>(
  function PlayerSearchSelect({
    players,
    value,
    onChange,
    placeholder = "Search player…",
    disabled = false,
    allowEmptyOption = false,
    emptyOptionLabel = "Any player",
    excludedIds = NO_IDS,
    recentIds = NO_IDS,
    autoFocus = false,
    ariaLabel,
    ariaDescribedBy,
    className,
  }: PlayerSearchSelectProps, ref) {
    const sortedPlayers = useMemo(
      () => [...players].sort((a, b) => collator.compare(a.name, b.name)),
      [players],
    );

    const options = useMemo<PlayerOption[]>(() => {
      const byId = new Map(sortedPlayers.map((player) => [player.id, player]));
      // Hidden players (their account left the league, #332) aren't offered, unless already picked.
      const available = (playerId: number) =>
        (typeof value === "number" && value === playerId) || (!excludedIds.includes(playerId) && !byId.get(playerId)?.hidden);

      const recent = recentIds
        .filter((id, index) => recentIds.indexOf(id) === index && byId.has(id) && available(id))
        .map((id) => byId.get(id)!);
      const recentSet = new Set(recent.map((player) => player.id));
      const rest = sortedPlayers.filter((player) => !recentSet.has(player.id) && available(player.id));

      const optionsList: PlayerOption[] = [
        ...recent.map((player) => ({ id: player.id, label: player.name, displayLabel: player.name, recent: true })),
        ...rest.map((player) => ({ id: player.id, label: player.name, displayLabel: player.name })),
      ];

      if (allowEmptyOption) {
        return [{ id: "", label: "", displayLabel: "" }, ...optionsList];
      }

      return optionsList;
    }, [allowEmptyOption, excludedIds, recentIds, sortedPlayers, value]);

    const selectedOption = useMemo<PlayerOption | null>(
      () => options.find((option) => option.id === value) ?? null,
      [options, value],
    );

    return (
      <Combobox
        items={options}
        value={selectedOption}
        onValueChange={(option) => onChange(option.id)}
        getItemLabel={(option) => option.displayLabel}
        disabled={disabled}
      >
        <ComboboxInput
          ref={ref}
          placeholder={placeholder}
          // Only once someone is picked: an empty field has nothing to clear.
          showClear={allowEmptyOption && value !== ""}
          // 48px tall, 16px text (iOS zooms on smaller), left-aligned (design-principles, Mobile first 6).
          className={cn(
            "h-12 truncate bg-card text-left text-base placeholder:text-muted-foreground lg:h-11",
            className,
          )}
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
        />
        <ComboboxContent>
          <ComboboxEmpty>No players found.</ComboboxEmpty>
          <ComboboxList<PlayerOption>>
            {(option) => (
              <ComboboxItem key={String(option.id)} value={option} className="min-h-12 gap-3 text-base lg:min-h-10 lg:text-sm">
                <span className="min-w-0 truncate" title={option.displayLabel || undefined}>
                  {option.id === "" ? emptyOptionLabel : option.displayLabel}
                </span>
                {option.recent ? <span className="shrink-0 text-xs text-muted-foreground">Recent</span> : null}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  },
);

PlayerSearchSelect.displayName = "PlayerSearchSelect";

export default PlayerSearchSelect;
