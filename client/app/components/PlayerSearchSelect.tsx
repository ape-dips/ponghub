"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import type { Player } from "@/lib/types";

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
};

export default function PlayerSearchSelect({
  players,
  value,
  onChange,
  placeholder = "Search players...",
  disabled = false,
  allowEmptyOption = false,
  emptyOptionLabel = "Any player",
  excludedIds = [],
}: PlayerSearchSelectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const sortedPlayers = useMemo(
    () => [...players].sort((a, b) => collator.compare(a.name, b.name)),
    [players],
  );

  const selectedPlayer = useMemo(
    () => (typeof value === "number" ? sortedPlayers.find((player) => player.id === value) : undefined),
    [sortedPlayers, value],
  );

  const normalizedQuery = query.trim().toLowerCase();

  const filteredPlayers = useMemo(() => {
    const shouldExclude = (playerId: number) =>
      excludedIds.includes(playerId) && !(typeof value === "number" && value === playerId);

    return sortedPlayers.filter((player) => {
      if (shouldExclude(player.id)) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return player.name.toLowerCase().includes(normalizedQuery);
    });
  }, [excludedIds, normalizedQuery, sortedPlayers, value]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      if (isOpen) {
        setHighlightedIndex(0);
        return;
      }

      if (selectedPlayer) {
        setQuery(selectedPlayer.name);
      } else {
        setQuery("");
      }
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isOpen, selectedPlayer]);

  const filteredCount = filteredPlayers.length;

  useEffect(() => {
    let nextIndex = highlightedIndex;

    if (filteredCount === 0) {
      nextIndex = 0;
    } else if (highlightedIndex > filteredCount - 1) {
      nextIndex = filteredCount - 1;
    } else {
      return;
    }

    if (nextIndex === highlightedIndex) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setHighlightedIndex(nextIndex);
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [filteredCount, highlightedIndex]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!containerRef.current || containerRef.current.contains(event.target as Node)) {
        return;
      }
      setIsOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };

    if (isOpen) {
      document.addEventListener("keydown", handleEscape);
      return () => {
        document.removeEventListener("keydown", handleEscape);
      };
    }

    return undefined;
  }, [isOpen]);

  const handleSelect = (playerId: number | "") => {
    onChange(playerId);
    setIsOpen(false);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      setIsOpen(true);
      return;
    }

    if (!isOpen) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredPlayers.length === 0) {
        return;
      }
      setHighlightedIndex((index) => Math.min(index + 1, filteredPlayers.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredPlayers.length === 0) {
        return;
      }
      setHighlightedIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const targetPlayer = filteredPlayers[highlightedIndex];
      if (targetPlayer) {
        handleSelect(targetPlayer.id);
      } else if (allowEmptyOption) {
        handleSelect("");
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <input
        ref={inputRef}
        type="text"
        value={isOpen ? query : selectedPlayer?.name ?? ""}
        onChange={(event) => {
          setQuery(event.target.value);
          setIsOpen(true);
        }}
        onFocus={() => {
          setIsOpen(true);
          setQuery(selectedPlayer?.name ?? "");
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        className="h-11 w-full rounded-lg border border-zinc-300 px-4 text-sm text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none disabled:cursor-not-allowed disabled:bg-zinc-100"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-haspopup="listbox"
        aria-autocomplete="list"
      />
      {isOpen && (
        <div className="absolute left-0 right-0 z-50 mt-2 max-h-60 overflow-y-auto rounded-lg border border-zinc-200 bg-white shadow-lg">
          {allowEmptyOption && (
            <button
              type="button"
              className="flex w-full items-center justify-between px-4 py-2 text-left text-sm text-zinc-600 transition hover:bg-zinc-100"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => handleSelect("")}
            >
              {emptyOptionLabel}
              {value === "" && <span className="text-xs text-zinc-400">Selected</span>}
            </button>
          )}
          {filteredPlayers.length === 0 ? (
            <p className="px-4 py-3 text-sm text-zinc-500">No players found. Keep typing...</p>
          ) : (
            <ul
              id={listboxId}
              role="listbox"
              aria-activedescendant={filteredPlayers[highlightedIndex]?.id.toString() ?? undefined}
            >
              {filteredPlayers.map((player, index) => {
                const isActive = highlightedIndex === index;
                const isSelected = value === player.id;
                return (
                  <li key={player.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm transition ${
                        isActive ? "bg-zinc-100 text-zinc-900" : "text-zinc-700"
                      } ${isSelected ? "font-semibold" : ""}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handleSelect(player.id)}
                    >
                      {player.name}
                      {isSelected && <span className="text-xs text-zinc-400">Selected</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
