import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False during server render and hydration, true once running in the browser.
 * For UI that must not differ between server and first client render (charts,
 * auth state from localStorage) without a setState-in-effect re-render.
 */
export function useIsMounted(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
