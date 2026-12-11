"use client";

import type { KeyboardEvent, Ref } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { selectScoreOnFocus } from "./scoreInput";

type ScoreStepperProps = {
  /** "Player one" or "Player two" */
  label: string;
  value: number;
  /** The higher score: drawn in the highlight colour. */
  leading: boolean;
  onChange: (value: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  inputRef: Ref<HTMLInputElement>;
};

const STEP_BUTTON = "h-12 w-full lg:h-11";

/**
 * A scoreboard digit with thumb-sized + and − above and below it. The digit is
 * a field in the tab order (type, or ↑/↓); the buttons are for touch and stay
 * out of it, since ↑/↓ and ←/→/Space do the same from the keyboard.
 */
export default function ScoreStepper({ label, value, leading, onChange, onKeyDown, inputRef }: ScoreStepperProps) {
  const lower = label.toLowerCase();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Button
        type="button"
        variant="outline"
        className={STEP_BUTTON}
        tabIndex={-1}
        aria-label={`Raise ${lower} score`}
        onClick={() => onChange(Math.min(value + 1, 99))}
      >
        <Plus className="size-5" aria-hidden="true" />
      </Button>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        aria-label={`${label} score`}
        className={cn(
          "h-20 w-full rounded-lg border border-transparent bg-transparent text-center font-stats text-6xl leading-none focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring",
          leading ? "text-highlight" : "text-foreground",
        )}
        value={value}
        onChange={(event) => {
          const next = Number.parseInt(event.target.value, 10);
          onChange(Number.isNaN(next) ? 0 : Math.min(next, 99));
        }}
        onKeyDown={onKeyDown}
        {...selectScoreOnFocus}
      />
      <Button
        type="button"
        variant="outline"
        className={STEP_BUTTON}
        tabIndex={-1}
        aria-label={`Lower ${lower} score`}
        onClick={() => onChange(Math.max(value - 1, 0))}
      >
        <Minus className="size-5" aria-hidden="true" />
      </Button>
    </div>
  );
}
