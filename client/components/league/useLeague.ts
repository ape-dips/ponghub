"use client";

import { useCallback } from "react";
import { usePathname } from "next/navigation";
import { leagueApiBase, leagueHref, splitLeaguePath } from "@/lib/leaguePaths";

// The league of the page being shown (#266, #323), read from the URL:
// /league/<id>/... is that league, the old URLs are the legacy league (null).

/** The current league's id, or null on the legacy league's old URLs. */
export function useLeagueId(): string | null {
  return splitLeaguePath(usePathname()).leagueId;
}

/** The current page path without the /league/<id> prefix, for "is this tab active". */
export function useLeaguePath(): string {
  return splitLeaguePath(usePathname()).path;
}

/** Turns a league page path ("/history") into a link that stays inside the current league. */
export function useLeagueHref(): (href: string) => string {
  const leagueId = useLeagueId();
  return useCallback((href: string) => leagueHref(leagueId, href), [leagueId]);
}

/** The base URL of the current league's API: /backend, or /backend/league/<id> inside a league. */
export function useLeagueApi(): string {
  return leagueApiBase(useLeagueId());
}
