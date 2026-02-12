"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRef, useEffect } from "react";

type ScoreSectionProps = {
  playerOneName?: string;
  playerTwoName?: string;
  playerOneScore: number;
  playerTwoScore: number;
  onPlayerOneScoreChange: (value: number) => void;
  onPlayerTwoScoreChange: (value: number) => void;
  focusedField?: "one" | "two" | null;
  onFocusField?: (field: "one" | "two" | null) => void;
};

export default function ScoreSection({
  playerOneName = "Player One",
  playerTwoName = "Player Two",
  playerOneScore,
  playerTwoScore,
  onPlayerOneScoreChange,
  onPlayerTwoScoreChange,
  focusedField,
  onFocusField,
}: ScoreSectionProps) {
  const playerOneInputRef = useRef<HTMLInputElement>(null);
  const playerTwoInputRef = useRef<HTMLInputElement>(null);

  // Handle keyboard input for the focused score field
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!focusedField) return;

      const currentScore = focusedField === "one" ? playerOneScore : playerTwoScore;
      const setScore =
        focusedField === "one" ? onPlayerOneScoreChange : onPlayerTwoScoreChange;

      // Number key input
      if (event.key >= "0" && event.key <= "9") {
        event.preventDefault();
        const digit = Number.parseInt(event.key, 10);
        // Allow single digit or two digit numbers
        let newScore = currentScore;
        if (currentScore < 10) {
          newScore = currentScore * 10 + digit;
        } else {
          newScore = digit;
        }
        // Cap at 99
        newScore = Math.min(newScore, 99);
        setScore(newScore);
        return;
      }

      // Backspace to clear
      if (event.key === "Backspace") {
        event.preventDefault();
        setScore(Math.floor(currentScore / 10));
        return;
      }

      // Arrow keys to increment/decrement
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setScore(Math.min(currentScore + 1, 99));
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setScore(Math.max(currentScore - 1, 0));
        return;
      }

      // Tab to switch fields
      if (event.key === "Tab") {
        event.preventDefault();
        if (focusedField === "one") {
          onFocusField?.("two");
          playerTwoInputRef.current?.focus();
        } else {
          onFocusField?.("one");
          playerOneInputRef.current?.focus();
        }
      }
    };

    if (focusedField) {
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [focusedField, playerOneScore, playerTwoScore, onPlayerOneScoreChange, onPlayerTwoScoreChange, onFocusField]);

  return (
    <div className="space-y-4" data-name="score-section">
      <div className="grid gap-4 md:grid-cols-2">
        {/* Player One Score */}
        <label className="flex flex-col gap-3">
          <div className="flex items-center justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="flex-shrink-0 px-4 py-2 text-xl font-bold"
              onClick={() => onPlayerOneScoreChange(Math.max(playerOneScore - 1, 0))}
              tabIndex={0}
            >
              −
            </Button>
            <Input
              ref={playerOneInputRef}
              type="text"
              inputMode="numeric"
              className="h-14 w-24 text-center text-2xl font-bold"
              value={playerOneScore}
              onChange={(event) => {
                const next = Number.parseInt(event.target.value, 10);
                onPlayerOneScoreChange(Number.isNaN(next) ? 0 : Math.min(next, 99));
              }}
              onFocus={() => onFocusField?.("one")}
              onBlur={() => onFocusField?.(null)}
              aria-label={`${playerOneName} score`}
            />
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="flex-shrink-0 px-4 py-2 text-xl font-bold"
              onClick={() => onPlayerOneScoreChange(Math.min(playerOneScore + 1, 99))}
              tabIndex={0}
            >
              +
            </Button>
          </div>
        </label>

        {/* Player Two Score */}
        <label className="flex flex-col gap-3">
          <div className="flex items-center justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="flex-shrink-0 px-4 py-2 text-xl font-bold"
              onClick={() => onPlayerTwoScoreChange(Math.max(playerTwoScore - 1, 0))}
              tabIndex={0}
            >
              −
            </Button>
            <Input
              ref={playerTwoInputRef}
              type="text"
              inputMode="numeric"
              className="h-14 w-24 text-center text-2xl font-bold"
              value={playerTwoScore}
              onChange={(event) => {
                const next = Number.parseInt(event.target.value, 10);
                onPlayerTwoScoreChange(Number.isNaN(next) ? 0 : Math.min(next, 99));
              }}
              onFocus={() => onFocusField?.("two")}
              onBlur={() => onFocusField?.(null)}
              aria-label={`${playerTwoName} score`}
            />
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="flex-shrink-0 px-4 py-2 text-xl font-bold"
              onClick={() => onPlayerTwoScoreChange(Math.min(playerTwoScore + 1, 99))}
              tabIndex={0}
            >
              +
            </Button>
          </div>
        </label>
      </div>
    </div>
  );
}
