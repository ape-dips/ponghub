"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import PageWrapper from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/auth/AccountContext";
import type { AccountUser } from "@/components/auth/accountApi";
import { SettingsFrame } from "../SettingsFrame";
import { leagueSettingsGroups, leagueSettingsHref } from "../sections";

// A league's settings (#326), at /league/<id>/settings: General, Members and
// Invite code, in the same frame as your own settings. For the league's admins
// and site admins; signed out, the page asks you to sign in, and anyone else is
// told who can see it.

type LeagueSettings = { id: string; name: string; rename: (name: string) => void };
const LeagueSettingsContext = createContext<LeagueSettings | null>(null);

/** The league whose settings are shown, and a way to show its new name after a rename. */
export function useLeagueSettings(): LeagueSettings {
  const league = useContext(LeagueSettingsContext);
  if (!league) throw new Error("useLeagueSettings() is only for a league's settings sections");
  return league;
}

/** Whether `user` may manage league `leagueId`: its admins, and site admins in any league. */
export const canManageLeague = (user: AccountUser | null, leagueId: string) =>
  !!user && (user.siteAdmin || user.memberships.some((m) => m.leagueId === leagueId && m.role === "admin"));

export const leagueSettingsTitle = (name: string) => `${name} settings`;

export default function LeagueSettingsShell({ league, children }: { league: { id: string; name: string }; children: ReactNode }) {
  const { status, user, openAccountSignIn } = useAccount();
  // The name the server rendered, until General renames the league.
  const [renamed, setRenamed] = useState<{ from: string; to: string } | null>(null);
  const name = renamed?.from === league.name ? renamed.to : league.name;
  const value = useMemo(() => ({ id: league.id, name, rename: (to: string) => setRenamed({ from: league.name, to }) }), [league.id, league.name, name]);
  const title = leagueSettingsTitle(name);
  const asked = useRef(false);

  useEffect(() => {
    if (status !== "ready" || asked.current) return;
    asked.current = true;
    if (!user) openAccountSignIn();
  }, [status, user, openAccountSignIn]);

  if (!user) {
    return (
      <PageWrapper title={title}>
        {status === "loading" ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : (
          <div className="flex flex-col items-start gap-4">
            <p className="text-muted-foreground">Sign in to see the settings of {name}.</p>
            <Button onClick={openAccountSignIn}>Sign in</Button>
          </div>
        )}
      </PageWrapper>
    );
  }

  if (!canManageLeague(user, league.id)) {
    return (
      <PageWrapper title={title}>
        <p className="text-muted-foreground">Only league admins can see this page.</p>
      </PageWrapper>
    );
  }

  return (
    <LeagueSettingsContext.Provider value={value}>
      <SettingsFrame title={title} home={leagueSettingsHref(league.id)} groups={leagueSettingsGroups(league.id)}>
        {children}
      </SettingsFrame>
    </LeagueSettingsContext.Provider>
  );
}
