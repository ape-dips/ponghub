import { ELO_BASE_COEFFICIENT } from "./config";
import { INITIAL_RATING } from "./elo";
import type { MmrConfig } from "./types";

export type RatingTier = {
  min: number;
  label: string;
  dotClassName: string;
};

const tierDefinitionsAscending: Array<Omit<RatingTier, "min">> = [
  { label: "Iron", dotClassName: "bg-zinc-600" },
  { label: "Bronze", dotClassName: "bg-amber-700" },
  { label: "Silver", dotClassName: "bg-zinc-300" },
  { label: "Gold", dotClassName: "bg-amber-400" },
  { label: "Platinum", dotClassName: "bg-cyan-400" },
  { label: "Diamond", dotClassName: "bg-sky-500" },
  { label: "Master", dotClassName: "bg-indigo-500" },
  { label: "Mythic", dotClassName: "bg-purple-500" },
];

const SILVER_INDEX = 2;

type TierConfig = {
  initialRating: number;
  baseCoefficient: number;
};

const resolveTierConfig = (config?: MmrConfig | TierConfig): TierConfig => {
  return {
    initialRating: Number.isFinite(config?.initialRating) ? config!.initialRating : INITIAL_RATING,
    baseCoefficient: Number.isFinite(config?.baseCoefficient) ? config!.baseCoefficient : ELO_BASE_COEFFICIENT,
  };
};

const buildRatingTiers = (config?: MmrConfig | TierConfig): RatingTier[] => {
  const resolved = resolveTierConfig(config);
  const tierIncrement = Math.max(1, resolved.baseCoefficient * 2);

  const tiersAscending = tierDefinitionsAscending.map((definition, index) => ({
    ...definition,
    min: resolved.initialRating + (index - SILVER_INDEX) * tierIncrement,
  }));

  return [...tiersAscending].reverse();
};

export const RATING_TIERS: RatingTier[] = buildRatingTiers();

const ratingTierCache = new Map<string, RatingTier[]>();

const getCachedRatingTiers = (config?: MmrConfig): RatingTier[] => {
  if (!config) {
    return RATING_TIERS;
  }

  const resolved = resolveTierConfig(config);
  const cacheKey = `${resolved.initialRating}:${resolved.baseCoefficient}`;
  const cached = ratingTierCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const tiers = buildRatingTiers(resolved);
  ratingTierCache.set(cacheKey, tiers);
  return tiers;
};

export const getRatingTier = (rating: number, config?: MmrConfig): RatingTier => {
  const tiersDescending = getCachedRatingTiers(config);
  for (const tier of tiersDescending) {
    if (rating >= tier.min) {
      return tier;
    }
  }

  return tiersDescending[tiersDescending.length - 1];
};
