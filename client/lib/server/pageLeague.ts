import "server-only";

import { notFound, permanentRedirect } from "next/navigation";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { GoneError, NotFoundError } from "@/lib/server/errors";
import { LEGACY_GROUP, type GroupRef } from "@/lib/server/groups";
import { leagueById } from "@/lib/server/routes/leagueScope";

// The league pages per league (#266, #323), mirroring the routes' scopes (#265).
// Each page has one implementation, at its old URL. app/league/[league]/...
// re-exports it, so there `params` carries the league's id:
// - no `league` param (the old URLs): the legacy league, exactly as before leagues;
// - `league` with the accounts toggle off: 404, so production has no league pages;
// - `league` = "legacy": the legacy league; any other known id: that league;
//   an unknown id: 404. Once the legacy league has moved (#414), proxy.ts sends
//   its URLs to the new league before any page renders; "legacy" here
//   (a prefetch, which skips the proxy) goes to the new league's Leaderboard.

export type PageParams = Promise<Record<string, string | string[] | undefined>> | undefined;

/** The league a page shows, from its route params. Calls notFound() for an unknown id or with the toggle off. */
export async function pageLeague(params: PageParams): Promise<GroupRef> {
  const leagueId = (await params)?.league;
  if (leagueId === undefined) return LEGACY_GROUP;
  if (!isFeatureEnabled("accounts") || typeof leagueId !== "string") notFound();
  try {
    return await leagueById(leagueId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    if (error instanceof GoneError) permanentRedirect(`/league/${error.league}`);
    throw error;
  }
}
