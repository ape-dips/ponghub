"use client";

import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { stepScore, typeDigit } from "@/lib/matchScores";
import { scoreSelected } from "./scoreInput";

type Scores = [number, number];

/** A dialog or a text field outside the form takes its own keys. */
const ownsKeys = (target: HTMLElement) =>
  target.closest('[role="dialog"], [role="alertdialog"]') !== null ||
  target.isContentEditable ||
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement;

/**
 * Keyboard scoring for the record-match form.
 * - Anywhere on the page: Enter submits, ←/→ widen or close the gap, Space swaps the winner.
 *   Not in a dialog or a field outside the form, such as the access code: those keys are theirs.
 * - In a score field: digits type, Backspace deletes, ↑/↓ step. Tab moves on as usual.
 */
export function useScoreKeys(scores: Scores, setScores: (scores: Scores) => void, isSubmitting: boolean) {
  const scoreRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)] as const;
  const formRef = useRef<HTMLFormElement>(null);
  const [one, two] = scores;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      // Capture phase: aria-expanded is still the live state of an open combobox.
      if (target instanceof HTMLElement && target.getAttribute("aria-expanded") === "true") return;
      // Buttons and links handle Space and Enter themselves.
      if (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement) return;
      // The backdate picker needs the arrow keys.
      if (target instanceof HTMLInputElement && target.type === "datetime-local") return;
      if (target instanceof HTMLElement && !formRef.current?.contains(target) && ownsKeys(target)) return;

      if (event.key === "Enter" && !event.isComposing) {
        if (formRef.current && !isSubmitting) {
          event.preventDefault();
          formRef.current.requestSubmit();
        }
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== " ") return;
      event.preventDefault();
      setScores(stepScore(event.key, one, two));
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [one, two, isSubmitting, setScores]);

  const scoreKeyDown = (index: 0 | 1) => (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const current = scores[index];
    const set = (value: number) => setScores(index === 0 ? [value, two] : [one, value]);

    if (event.key >= "0" && event.key <= "9") {
      event.preventDefault();
      set(typeDigit(current, Number.parseInt(event.key, 10), scoreSelected(event.currentTarget)));
    } else if (event.key === "Backspace") {
      event.preventDefault();
      set(Math.floor(current / 10));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      set(Math.min(current + 1, 99));
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      set(Math.max(current - 1, 0));
    }
  };

  return { formRef, scoreRefs, scoreKeyDown };
}
