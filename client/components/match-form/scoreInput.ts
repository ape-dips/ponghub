import type { FocusEvent, MouseEvent } from "react";

/**
 * Props for a score box: focusing it selects the number, so typing replaces
 * the prefilled score instead of adding to it (11-9, tap the 9, type 7: 11-7,
 * not 11-97). The mouseup would otherwise drop the selection again, and
 * iOS sends one after every tap.
 */
export const selectScoreOnFocus = {
  onFocus: (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select(),
  onMouseUp: (event: MouseEvent<HTMLInputElement>) => event.preventDefault(),
};

/** True when the box's whole number is selected, so a typed digit replaces it. */
export const scoreSelected = (input: HTMLInputElement) =>
  input.value.length > 0 && input.selectionStart === 0 && input.selectionEnd === input.value.length;
