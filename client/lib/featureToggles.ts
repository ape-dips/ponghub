const parseBoolean = (value: string | undefined, fallback: boolean): boolean => {
  if (typeof value !== "string") {
    return fallback;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no" || normalized === "off") {
    return false;
  }

  return fallback;
};

export type FeatureToggleKey = keyof typeof FEATURE_REGISTRY;

export type FeatureToggleDefinition = {
  description: string;
  defaultEnabled: boolean;
  envValue?: string;
};

export const getNumericConfig = (value: string | undefined, fallback: number): number => {
  if (typeof value !== "string") {
    return fallback;
  }

  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

const FEATURE_REGISTRY = {
  placementRules: {
    description:
      "Hide players from the leaderboard until they complete placement matches (10 games, 5 unique opponents).",
    defaultEnabled: true,
    envValue: process.env.NEXT_PUBLIC_TOGGLE_PLACEMENT_RULES,
  },
  headToHeadTab: {
    description: "Expose the player head-to-head tab and ledger table.",
    defaultEnabled: true,
    envValue: process.env.NEXT_PUBLIC_TOGGLE_HEAD_TO_HEAD_TAB,
  },
  leaderboardMatchTotals: {
    description: "Surface total games, wins, and losses in the leaderboard table.",
    defaultEnabled: false,
    envValue:
      process.env.NEXT_PUBLIC_TOGGLE_LEADERBOARD_MATCH_TOTALS ??
      process.env.NEXT_PUBLIC_TOGGLE_STANDINGS_MATCH_TOTALS,
  },
} satisfies Record<string, FeatureToggleDefinition>;

const cache = new Map<FeatureToggleKey, boolean>();

export const isFeatureEnabled = (key: FeatureToggleKey): boolean => {
  if (cache.has(key)) {
    return cache.get(key) ?? false;
  }

  const definition = FEATURE_REGISTRY[key];
  if (!definition) {
    cache.set(key, false);
    return false;
  }

  const resolved = parseBoolean(definition.envValue, definition.defaultEnabled);

  cache.set(key, resolved);
  return resolved;
};

export const getFeatureToggleSummary = () => {
  return (Object.keys(FEATURE_REGISTRY) as FeatureToggleKey[]).map((key) => ({
    key,
    description: FEATURE_REGISTRY[key].description,
    enabled: isFeatureEnabled(key),
    envValue: FEATURE_REGISTRY[key].envValue ?? null,
  }));
};
