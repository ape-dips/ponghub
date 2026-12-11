"use client";

import { useCallback, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { LeaderboardFilters } from "@/lib/leaderboardRows";

type FilterName = keyof LeaderboardFilters;

const FILTERS: FilterName[] = ["hideInactive", "hidePlacement"];
const YEAR_SECONDS = 31_536_000;

function readCookies(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const pair of document.cookie.split("; ").filter(Boolean)) {
    const [key, ...rest] = pair.split("=");
    if (key) map[key] = rest.join("=");
  }
  return map;
}

/**
 * The Leaderboard's display settings. They live in the URL (the server filters
 * by them) and in a cookie that remembers them for a year.
 */
export function useLeaderboardFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const filters: LeaderboardFilters = {
    hideInactive: searchParams.get("hideInactive") === "true",
    hidePlacement: searchParams.get("hidePlacement") === "true",
  };

  // Copy saved cookie settings into the URL, so the checkboxes match what the
  // server rendered from the cookie.
  useEffect(() => {
    const cookies = readCookies();
    const next = new URLSearchParams(searchParams.toString());
    let changed = false;
    for (const name of FILTERS) {
      if (searchParams.get(name) === null && cookies[name] !== undefined) {
        next.set(name, cookies[name]);
        changed = true;
      }
    }
    if (changed) router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  const apply = useCallback(
    (changes: Partial<LeaderboardFilters>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [name, value] of Object.entries(changes)) {
        document.cookie = `${name}=${value}; path=/; max-age=${YEAR_SECONDS}`;
        next.set(name, value ? "true" : "false");
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const setFilter = useCallback((name: FilterName, value: boolean) => apply({ [name]: value }), [apply]);
  const showAll = useCallback(() => apply({ hideInactive: false, hidePlacement: false }), [apply]);

  return { filters, setFilter, showAll };
}
