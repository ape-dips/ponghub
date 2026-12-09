import type { ChangelogEdit } from "./changelog";

/** What's New starts here: older commits were written for developers. */
export const CHANGELOG_SINCE = "2026-12-01";

/**
 * Changelog lines fixed after their commit was merged, keyed by the commit's
 * sha (7 characters or more). null hides the commit. Before a merge, use a
 * "Changelog: …" line in the PR description instead (CLAUDE.md, "Changelog").
 */
export const CHANGELOG_EDITS: Record<string, ChangelogEdit> = {
  // Merged before PR titles were conventional commits.
  "3f2da62": {
    kind: "new",
    area: "Tournaments",
    text: "Groups + knockout tournaments, and a new layout for phones with a tab bar at the bottom",
  },
  "3bcb42a": { kind: "new", area: "Tournaments", text: "Group matches can be played in any order" },
  bd20cd6: { kind: "new", area: "Record match", text: "Tapping a score box selects the score, so typing replaces it" },
  bdadaac: { kind: "new", area: "History", text: "History shows 50 matches at a time, with Show more for older ones" },
  "4468305": {
    kind: "new",
    area: "Tournaments",
    text: "The top seeds head one group each and everyone else is drawn at random",
  },
  c27f5a6: { kind: "new", area: "Sign in", text: "After 10 wrong codes, a device waits 15 minutes before it can try again" },
  // The More links it added were replaced by the footer icons (this PR's own entry).
  "4ac8fbd": null,
  "43ad5a8": { kind: "new", text: "The browser tab shows a table tennis paddle" },
};
