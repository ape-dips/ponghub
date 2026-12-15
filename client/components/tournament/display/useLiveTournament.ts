"use client";

import { useEffect, useState } from "react";
import { useLeagueApi } from "@/components/league/useLeague";
import type { Tournament } from "@/lib/types";

/** How often the screen asks for new results. Reads are cheap and uncached. */
export const POLL_MS = 10_000;
/** How long a new result stays lit up. */
const FRESH_MS = 12_000;

const newestRecord = (t: Tournament) => Math.max(0, ...t.matches.flatMap((m) => m.matchRecordIds ?? []));

/**
 * The tournament, kept current: it reloads every POLL_MS and whenever the tab
 * comes back into view. `fresh` holds the matches whose result arrived in the
 * last reload (new record ids, so an edited result counts too), for a moment.
 * A failed reload keeps showing the last state: a wall screen shows no errors.
 */
export function useLiveTournament(initial: Tournament) {
  const api = useLeagueApi();
  const [tournament, setTournament] = useState(initial);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let current = initial;
    let cancelled = false;
    let clearFresh: number | undefined;

    const reload = async () => {
      try {
        const response = await fetch(`${api}/tournaments/${initial.id}`, { cache: "no-store" });
        if (!response.ok || cancelled) return;
        const next = (await response.json()) as Tournament;
        if (cancelled) return;
        const seen = newestRecord(current);
        const arrived = next.matches.filter((m) => (m.matchRecordIds ?? []).some((id) => id > seen)).map((m) => m.id);
        current = next;
        setTournament(next);
        if (arrived.length > 0) {
          setFresh(new Set(arrived));
          window.clearTimeout(clearFresh);
          clearFresh = window.setTimeout(() => setFresh(new Set()), FRESH_MS);
        }
      } catch {
        // Offline for a moment: the next reload catches up.
      }
    };

    const timer = window.setInterval(reload, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(clearFresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [api, initial]);

  return { tournament, fresh };
}

/** Keeps the screen on while the page is open, where the browser allows it. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let released = false;
    const request = () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      navigator.wakeLock
        .request("screen")
        .then((sentinel) => {
          if (released) void sentinel.release();
          else lock = sentinel;
        })
        .catch(() => {
          // Not allowed here (no user gesture yet, battery saver): the screen may sleep.
        });
    };
    request();
    // The browser drops the lock when the tab is hidden; take it again on return.
    document.addEventListener("visibilitychange", request);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);
}
