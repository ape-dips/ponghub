import type { MmrConfig } from "./types";

const parseNumber = (rawValue: string | undefined, fallback: number): number => {
  if (!rawValue) {
    return fallback;
  }

  const parsed = Number.parseFloat(rawValue);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseBoolean = (rawValue: string | undefined, fallback: boolean): boolean => {
  if (rawValue === undefined) {
    return fallback;
  }

  const normalized = rawValue.trim().toLowerCase();
  if (!normalized) {
    return fallback;
  }

  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  return fallback;
};

// Base path for /backend/* calls. Only client components fetch from it (in
// effects and handlers, so always in the browser); server code calls the
// services directly.
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/backend";

export const SCREENSAVER_IDLE_TIMEOUT_MS = parseNumber(
  process.env.NEXT_PUBLIC_SCREENSAVER_IDLE_TIMEOUT_MS,
  60_000,
);

export const SCREENSAVER_ENABLED = parseBoolean(
  process.env.NEXT_PUBLIC_SCREENSAVER ?? process.env.SCREENSAVER,
  false,
);

export const ELO_BASE_COEFFICIENT = parseNumber(
  process.env.NEXT_PUBLIC_ELO_BASE_COEFFICIENT,
  64,
);

export const INACTIVE_THRESHOLD_DAYS = parseNumber(
  process.env.PONGHUB_INACTIVE_THRESHOLD_DAYS,
  14,
);

export const LEADERBOARD_STREAK_THRESHOLD_DEFAULT = 3;

export const INITIAL_RATING = 400;

// Canonical MMR defaults. baseCoefficient is 64 (not 32) because lib/elo.ts
// has always sourced this value from ELO_BASE_COEFFICIENT in this file, so
// 64 is what has run in production. The 32 in lib/server/services/seasons.ts
// was a stale local copy.
export const DEFAULT_MMR_CONFIG: MmrConfig = {
  initialRating: INITIAL_RATING,
  baseCoefficient: ELO_BASE_COEFFICIENT,
  minMargin: 2,
  maxMargin: 11,
};

/** History rows shown at first and added by each "Show more": the feed never renders the whole history at once (#243). */
export const MATCH_HISTORY_PAGE_SIZE = 50;

/**
 * The time zone the league plays in. Hours, weekdays and "yesterday" are read in
 * it, so the server and every browser show the same text. PongHub's leagues play
 * in Norway; there is no per-league setting.
 */
export const LEAGUE_TIME_ZONE = "Europe/Oslo";
