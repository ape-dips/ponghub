"use client";

import { useCallback } from "react";
import { usePathname } from "next/navigation";
import { groupApiBase, groupHref, splitGroupPath } from "@/lib/groupPaths";

// The group of the page being shown (#266), read from the URL: /group/<slug>/...
// is that group's league, the old URLs are the legacy league (null).

/** The current group's slug, or null on the legacy league's URLs. */
export function useGroupSlug(): string | null {
  return splitGroupPath(usePathname()).slug;
}

/** The current page path without the /group/<slug> prefix, for "is this tab active". */
export function useLeaguePath(): string {
  return splitGroupPath(usePathname()).path;
}

/** Turns a league page path ("/history") into a link that stays inside the current group. */
export function useGroupHref(): (href: string) => string {
  const slug = useGroupSlug();
  return useCallback((href: string) => groupHref(slug, href), [slug]);
}

/** The base URL of the current group's league API: /backend, or /backend/group/<slug> inside a group. */
export function useGroupApi(): string {
  return groupApiBase(useGroupSlug());
}
