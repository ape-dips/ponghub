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

const clientDefaultBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/backend";
const serverPublicBaseUrl = clientDefaultBaseUrl.startsWith("http")
  ? clientDefaultBaseUrl
  : undefined;
const serverDefaultBaseUrl =
  process.env.INTERNAL_API_BASE_URL ??
  serverPublicBaseUrl ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}/backend` : "http://127.0.0.1:3000/backend");

export const API_BASE_URL =
  typeof window === "undefined" ? serverDefaultBaseUrl : clientDefaultBaseUrl;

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

export const RATING_TIER_BASE = parseNumber(
  process.env.NEXT_PUBLIC_RATING_TIER_BASE,
  150,
);

const parsedTierIncrement = parseNumber(
  process.env.NEXT_PUBLIC_RATING_TIER_INCREMENT,
  100,
);

export const RATING_TIER_INCREMENT = parsedTierIncrement > 0 ? parsedTierIncrement : 300;

export const INACTIVE_THRESHOLD_DAYS = parseNumber(
  process.env.PONGHUB_INACTIVE_THRESHOLD_DAYS,
  14,
);

export const LEADERBOARD_STREAK_THRESHOLD_DEFAULT = 3;
export const STANDINGS_STREAK_THRESHOLD_DEFAULT = LEADERBOARD_STREAK_THRESHOLD_DEFAULT;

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
