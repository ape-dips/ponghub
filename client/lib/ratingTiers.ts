import { RATING_TIER_BASE, RATING_TIER_INCREMENT } from "./config";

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

const tierIncrement = Math.max(1, RATING_TIER_INCREMENT);

const tiersAscending = tierDefinitionsAscending.map((definition, index) => ({
  ...definition,
  min: RATING_TIER_BASE + tierIncrement * index,
}));

const tiersDescending = [...tiersAscending].reverse();

export const RATING_TIERS: RatingTier[] = tiersDescending;

export const getRatingTier = (rating: number): RatingTier => {
  for (const tier of RATING_TIERS) {
    if (rating >= tier.min) {
      return tier;
    }
  }

  return tiersAscending[0];
};
