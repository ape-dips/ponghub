import type { MouseEvent } from "react";

// Record match on `/` for someone signed in and in no league (#339): they can't
// record anywhere yet, so it points at the invite code field above the table
// (JoinLeaguePrompt) instead of opening a form that can't be sent.

/** The invite code field (JoinLeagueForm). */
export const JOIN_FIELD_ID = "join-code";
/** The prompt's line that says why, read out with the field and with Record match. */
export const JOIN_WHY_ID = "join-league-why";

/** Moves focus to the invite code field, which scrolls it into view. */
function focusJoinField(event: MouseEvent<HTMLAnchorElement>) {
  const field = document.getElementById(JOIN_FIELD_ID);
  if (!field) return;
  event.preventDefault();
  field.focus();
}

/** The props that turn a Record match link into the way to the invite code field. */
export const joinFirstLink = {
  href: `#${JOIN_FIELD_ID}`,
  onClick: focusJoinField,
  "aria-describedby": JOIN_WHY_ID,
  title: "Join a league to record matches",
} as const;
