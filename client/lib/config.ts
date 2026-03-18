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

export const apiFetch: typeof fetch = (input, init = {}) => {
  if (typeof window !== "undefined") return fetch(input, init);
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!bypass) return fetch(input, init);
  const headers = new Headers(init.headers);
  headers.set("x-vercel-protection-bypass", bypass);
  return fetch(input, { ...init, headers });
};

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

export const LEADERBOARD_STREAK_THRESHOLD_DEFAULT = 3;
export const STANDINGS_STREAK_THRESHOLD_DEFAULT = LEADERBOARD_STREAK_THRESHOLD_DEFAULT;
