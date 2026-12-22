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

type FeatureToggleDefinition = {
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
  accounts: {
    description:
      "User accounts and groups (#257): sign-up, sign-in, session and group routes. Off in production until the epic ships, so nothing changes for players mid-tournament.",
    defaultEnabled: false,
    // A getter, so tests can switch it per test (resetFeatureToggleCache). Next still
    // inlines the value into client bundles at build time.
    get envValue() {
      return process.env.NEXT_PUBLIC_TOGGLE_ACCOUNTS;
    },
  },
  groupedLeaderboard: {
    description:
      "All leagues at / (accounts on) grouped by league (#426): each league's top 5 with its own ranks, your row and a link to its Leaderboard. Off: one table across leagues.",
    defaultEnabled: false,
    get envValue() {
      return process.env.NEXT_PUBLIC_TOGGLE_GROUPED_LEADERBOARD;
    },
  },
} satisfies Record<string, FeatureToggleDefinition>;

const cache = new Map<FeatureToggleKey, boolean>();

/** Tests only: forget resolved toggles so a stubbed env var takes effect. */
export const resetFeatureToggleCache = () => cache.clear();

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
