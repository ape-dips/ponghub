import { useSyncExternalStore } from "react";

/**
 * State that lives outside React, for providers that wrap every page (#386).
 * Components read it with useSyncExternalStore (useStore), so a change
 * re-renders just the components that read it. Kept in a provider's own
 * state, every change would change the context value, and React sends a
 * context change into every Suspense boundary below that hasn't hydrated
 * yet: a page still streaming in is then dropped and rendered again on the
 * client, leaving the streamed copy hidden in the DOM.
 */
export type Store<T extends object> = {
  get: () => T;
  /** What the server rendered, for hydration. */
  getServer: () => T;
  /** Merges `change` in and tells the readers, if anything changed. */
  set: (change: Partial<T> | ((current: T) => Partial<T>)) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createStore<T extends object>(initial: T, server: T = initial): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    getServer: () => server,
    set(change) {
      const next = typeof change === "function" ? change(state) : change;
      const keys = Object.keys(next) as (keyof T)[];
      if (keys.every((key) => Object.is(state[key], next[key]))) return;
      state = { ...state, ...next };
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The store's state; the server's during hydration, then the browser's. */
export function useStore<T extends object>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServer);
}
