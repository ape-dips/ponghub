import type { Metadata } from "next";
import { isFeatureEnabled } from "@/lib/featureToggles";

/** A league's Leaderboard: the old URL with the toggle off, /league/<id> with it on. */
export const leagueMetadata: Metadata = {
  title: "Leaderboard | PongHub",
};

/** `/`: with accounts on it's every league (#333), and its title says so (#339), for the browser tab on a phone. */
export const homeMetadata: Metadata = isFeatureEnabled("accounts") ? { title: "All Leagues Leaderboard | PongHub" } : leagueMetadata;
