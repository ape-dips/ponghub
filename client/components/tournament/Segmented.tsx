"use client";

import type { KeyboardEvent } from "react";

type Option = { value: string; label: string; title?: string };

type SegmentedProps = {
  /** Accessible name of the group, e.g. "Round". */
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  className?: string;
};

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** The segment a key moves to from `current` (wrapping round), or null for other keys. */
function target(key: string, current: number, count: number): number | null {
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  const step = STEPS[key];
  return step === undefined ? null : (current + step + count) % count;
}

/**
 * A row of mutually exclusive choices (a radio group drawn as a segmented
 * control): 44px tall below lg, the selected segment filled with primary.
 * Like native radios it is one Tab stop, the selected segment; the arrow keys
 * (and Home/End) move the choice.
 */
export function Segmented({ label, value, options, onChange, className = "" }: SegmentedProps) {
  const current = Math.max(options.findIndex((option) => option.value === value), 0);
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = target(event.key, current, options.length);
    if (next === null) return;
    event.preventDefault();
    onChange(options[next].value);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={handleKeyDown} className={`flex w-full gap-1 rounded-lg bg-muted p-1 ${className}`}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={index === current ? 0 : -1}
            aria-label={option.title}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={`h-11 min-w-0 flex-1 truncate rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-9 ${
              selected ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
