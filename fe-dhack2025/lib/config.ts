const parseNumber = (rawValue: string | undefined, fallback: number): number => {
  if (!rawValue) {
    return fallback;
  }

  const parsed = Number.parseFloat(rawValue);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:5000";

export const SCREENSAVER_IDLE_TIMEOUT_MS = parseNumber(
  process.env.NEXT_PUBLIC_SCREENSAVER_IDLE_TIMEOUT_MS,
  60_000,
);

export const ELO_BASE_COEFFICIENT = parseNumber(
  process.env.NEXT_PUBLIC_ELO_BASE_COEFFICIENT,
  32,
);
