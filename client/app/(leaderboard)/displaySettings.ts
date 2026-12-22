import "server-only";

import { cookies } from "next/headers";
import { INACTIVE_THRESHOLD_DAYS, LEADERBOARD_STREAK_THRESHOLD_DEFAULT } from "@/lib/config";
import { getNumericConfig, isFeatureEnabled } from "@/lib/featureToggles";
import type { LeaderboardFilters } from "@/lib/leaderboardRows";
import { SHOW_ALL_COOKIE, readShowAll } from "@/lib/leaderboardShowAll";

export type SearchParams = Record<string, string | string[] | undefined>;

const DAY_MS = 86_400_000;

/** A display setting from the URL, else the cookie that remembers it. */
function readFilter(searchParams: SearchParams, cookieValue: string | undefined, name: string): boolean {
  const param = searchParams[name];
  if (param === undefined) return cookieValue === "true";
  return Array.isArray(param) ? param.includes("true") : param === "true";
}

/** What the Leaderboard shows, the league's and the combined one alike: the toggles and the viewer's display settings. */
export async function leaderboardDisplay(searchParams: Promise<SearchParams> | undefined, now: number) {
  const resolved = (await searchParams) ?? {};
  const cookieStore = await cookies();
  const filters: LeaderboardFilters = {
    hideInactive: readFilter(resolved, cookieStore.get("hideInactive")?.value, "hideInactive"),
    hidePlacement: readFilter(resolved, cookieStore.get("hidePlacement")?.value, "hidePlacement"),
  };
  return {
    filters,
    showAllOnPhones: readShowAll(cookieStore.get(SHOW_ALL_COOKIE)?.value),
    placementRulesActive: isFeatureEnabled("placementRules"),
    leaderboardTotalsVisible: isFeatureEnabled("leaderboardMatchTotals"),
    streakThreshold: getNumericConfig(
      process.env.NEXT_PUBLIC_LEADERBOARD_STREAK_THRESHOLD ?? process.env.NEXT_PUBLIC_STANDINGS_STREAK_THRESHOLD,
      LEADERBOARD_STREAK_THRESHOLD_DEFAULT,
    ),
    lastPlayedCutoff: now - INACTIVE_THRESHOLD_DAYS * DAY_MS,
  };
}
