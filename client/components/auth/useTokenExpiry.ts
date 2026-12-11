"use client";

import { useEffect } from "react";
import { getTokenExpiry, isTokenExpired } from "./tokenExpiry";

// Browsers clamp setTimeout delays above 2^31-1 ms (~24.8 days) to fire immediately.
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Calls `onExpire` as soon as `token` expires, so the UI shows "Sign in"
 * instead of letting the user fill in a form the server will reject.
 */
export function useTokenExpiry(token: string | null, onExpire: () => void): void {
  useEffect(() => {
    if (!token) return;

    const expireIfStale = () => {
      if (isTokenExpired(token)) onExpire();
    };
    expireIfStale();

    const exp = getTokenExpiry(token);
    const timeoutId =
      exp === null
        ? undefined
        : window.setTimeout(expireIfStale, Math.min(Math.max(exp * 1000 - Date.now(), 0), MAX_TIMEOUT_MS));

    // Timers pause while a laptop sleeps, so re-check when the tab comes back.
    const handleVisibility = () => {
      if (document.visibilityState === "visible") expireIfStale();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [token, onExpire]);
}
