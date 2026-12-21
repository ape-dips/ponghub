"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAccount } from "@/components/auth/AccountContext";
import { createStore, useStore } from "@/lib/store";
import { leagueOfPage, navHref, navLeague, type NavLeague } from "@/lib/navLeague";

// Where the nav goes on pages of no league (#339): lib/navLeague.ts. The league
// the user was last in is kept in memory only, for this tab, never in storage.
const lastLeague = createStore<{ id: string | null }>({ id: null });

/** Remembers the league of each page shown, for the nav on `/` and your settings. The site header calls it. */
export function useRememberLeague(): void {
  const pathname = usePathname() ?? "/";
  useEffect(() => {
    const id = leagueOfPage(pathname);
    if (id !== null) lastLeague.set({ id });
  }, [pathname]);
}

export type NavLinks = {
  target: NavLeague;
  /** A league page path ("/history") where the nav goes. */
  toHref: (href: string) => string;
  /** The link's accessible name when it goes to one of your leagues from a page of no league: "History in Oslo". */
  nameFor: (label: string, href: string) => string | undefined;
};

/** The nav's links: the current league's pages, or on a page of no league, the user's league. */
export function useNavLeague(): NavLinks {
  const pathname = usePathname() ?? "/";
  const { enabled, user } = useAccount();
  const { id: last } = useStore(lastLeague);
  const target = navLeague(pathname, enabled && user ? user.memberships : null, last);
  const toHref = (href: string) => navHref(target, href);
  const nameFor = (label: string, href: string) =>
    target.kind === "yours" && href !== "/" ? `${label} in ${target.name}` : undefined;
  return { target, toHref, nameFor };
}
