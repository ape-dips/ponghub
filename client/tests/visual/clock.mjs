// No imports on purpose: freeze-time.mjs preloads this into every server process.

/** The instant the server and browser clocks are frozen at (a Thursday noon, UTC). */
export const VISUAL_NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
