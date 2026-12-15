"use client";

import { useState } from "react";
import { useAccount } from "@/components/auth/AccountContext";
import JoinLeagueForm from "@/components/settings/JoinLeagueForm";

/**
 * Above the combined Leaderboard (#333), for someone signed in but in no league:
 * the invite code field. It stays after joining, to show where they joined and a
 * way there. Nothing for visitors signed out or already in a league.
 */
export default function JoinLeaguePrompt() {
  const { enabled, user, refresh } = useAccount();
  const [joined, setJoined] = useState(false);
  if (!enabled || !user || (user.memberships.length > 0 && !joined)) return null;
  return (
    <section
      aria-labelledby="join-league-heading"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 xl:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="join-league-heading" className="text-base font-semibold text-foreground">
          Join a league
        </h2>
        <p className="text-sm text-muted-foreground">
          You&apos;re not in a league yet. Ask someone in one for its invite code.
        </p>
      </div>
      <JoinLeagueForm
        user={user}
        onJoined={async () => {
          setJoined(true);
          await refresh();
        }}
      />
    </section>
  );
}
