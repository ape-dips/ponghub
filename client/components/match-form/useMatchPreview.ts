"use client";

import { useEffect, useState } from "react";
import { useLeagueApi } from "@/components/league/useLeague";
import type { MatchPreview } from "@/lib/types";

const LOAD_ERROR = "Could not load head-to-head stats.";

/**
 * The head-to-head preview for the picked pair. A result is tagged with the
 * pair (and reload) it belongs to, so a stale answer for another pair is
 * never shown, without resetting state from the effect.
 */
export function useMatchPreview(playerOneId: number | "", playerTwoId: number | "") {
  const api = useLeagueApi();
  const [reloadKey, setReloadKey] = useState(0);
  const key =
    typeof playerOneId === "number" && typeof playerTwoId === "number" && playerOneId !== playerTwoId
      ? `${playerOneId}-${playerTwoId}-${reloadKey}`
      : null;
  const [result, setResult] = useState<{ key: string; preview: MatchPreview | null; error: string | null } | null>(null);

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    fetch(`${api}/matchup?player_one=${playerOneId}&player_two=${playerTwoId}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(LOAD_ERROR);
        return response.json() as Promise<MatchPreview>;
      })
      .then((preview) => setResult({ key, preview, error: null }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setResult({ key, preview: null, error: error instanceof Error ? error.message : LOAD_ERROR });
      });
    return () => controller.abort();
  }, [api, key, playerOneId, playerTwoId]);

  const current = result && result.key === key ? result : null;
  return {
    preview: current?.preview ?? null,
    error: current?.error ?? null,
    isLoading: key !== null && current === null,
    reload: () => setReloadKey((n) => n + 1),
  };
}
