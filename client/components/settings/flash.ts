"use client";

import { useEffect, useState } from "react";

// A message for a settings section you're sent to after acting somewhere else
// (#326): "You're now a member of Harstad." on Your leagues after demoting
// yourself, "Deleted Harstad." on Site > Leagues. It lives in this module, so it
// survives the client-side navigation and is shown once.

export type FlashKey = "your-leagues" | "site-leagues";

const pending = new Map<FlashKey, string>();

/** Leaves `message` for the section `key` to show when it next mounts. */
export function setFlash(key: FlashKey, message: string): void {
  pending.set(key, message);
}

/**
 * The message left for `key`, or null. Read during the first render and cleared
 * after it (twice in dev, React's strict mode, reads the same message).
 */
export function useFlash(key: FlashKey): string | null {
  const [message] = useState(() => pending.get(key) ?? null);
  useEffect(() => {
    pending.delete(key);
  }, [key]);
  return message;
}
