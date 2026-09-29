"use client";

import { forwardRef, useMemo } from "react";
import type { Player } from "@/lib/types";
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
  autoFocus?: boolean;
  /** Accessible name, for call sites without an associated <label> */
  ariaLabel?: string;
};

type PlayerOption = {
  id: number | "";
  label: string;
  displayLabel: string;
};

const PlayerSearchSelect = forwardRef<HTMLInputElement, PlayerSearchSelectProps>(
  function PlayerSearchSelect({
    players,
    value,
    onChange,
    placeholder = "Search player…",
    disabled = false,
    allowEmptyOption = false,
    emptyOptionLabel = "Any player",
    excludedIds = [],
    autoFocus = false,
    ariaLabel,
  }: PlayerSearchSelectProps, ref) {
    const sortedPlayers = useMemo(
      () => [...players].sort((a, b) => collator.compare(a.name, b.name)),
      [players],
    );

    const options = useMemo<PlayerOption[]>(() => {
      const shouldExclude = (playerId: number) =>
        excludedIds.includes(playerId) && !(typeof value === "number" && value === playerId);

      const playersList = sortedPlayers.filter((player) => {
        if (shouldExclude(player.id)) {
          return false;
        }
        return true;
      });
      const optionsList = playersList.map((player) => ({
        id: player.id,
        label: player.name,
        displayLabel: player.name,
      }));

      if (allowEmptyOption) {
        return [{ id: "", label: "", displayLabel: "" }, ...optionsList];
      }

      return optionsList;
    }, [allowEmptyOption, emptyOptionLabel, excludedIds, sortedPlayers, value]);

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
          showClear={allowEmptyOption}
          className="text-center"
          autoFocus={autoFocus}
          aria-label={ariaLabel}
        />
        <ComboboxContent>
          <ComboboxEmpty>No players found.</ComboboxEmpty>
          <ComboboxList<PlayerOption>>
            {(option) => (
              <ComboboxItem key={String(option.id)} value={option}>
                {option.id === "" ? emptyOptionLabel : option.displayLabel}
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
