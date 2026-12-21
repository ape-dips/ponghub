/**
 * pa11y-ci — WCAG 2.1 AA checks against a running app (see `pnpm test:a11y`).
 *
 * Env:
 *   PA11Y_BASE_URL     app under test (default: this worktree's dev server,
 *                      see scripts/worktree-env.mjs)
 *   PA11Y_CHROME_PATH  Chrome/Chromium executable. Puppeteer's bundled
 *                      download is disabled in pnpm-workspace.yaml, so this
 *                      must point at an installed browser.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- pa11y-ci only loads CommonJS configs
const { currentWorktreeEnv } = require("./scripts/worktree-env.mjs");
const baseUrl = (process.env.PA11Y_BASE_URL ?? `http://127.0.0.1:${currentWorktreeEnv().port}`).replace(/\/$/, "");

const paths = [
  "/",
  "/players",
  "/players/insights?player=3",
  "/players/compare",
  "/matchup?a=2&b=3",
  "/match/report",
  "/match/voice",
  "/history",
  "/stats",
  "/whats-new",
  "/privacy",
  "/tournament",
];

module.exports = {
  defaults: {
    standard: "WCAG2AA",
    runners: ["axe", "htmlcs"],
    // axe reports "incomplete" when it can't measure (SVG chart labels, glyph-only
    // text like ↑ ▾). Surface those as warnings; real violations still fail.
    levelCapWhenNeedsReview: "warning",
    timeout: 60000,
    wait: 1000,
    // The Next.js dev-tools badge is not part of the app
    hideElements: "nextjs-portal",
    chromeLaunchConfig: {
      executablePath: process.env.PA11Y_CHROME_PATH,
      args: ["--no-sandbox"],
    },
  },
  urls: paths.map((path) => `${baseUrl}${path}`),
};
