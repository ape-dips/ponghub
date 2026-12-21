"use client";

import { useState } from "react";
import { useAccount } from "@/components/auth/AccountContext";
import JoinLeagueForm from "@/components/settings/JoinLeagueForm";
import { JOIN_WHY_ID } from "./joinFirst";

/**
 * Above the combined Leaderboard (#333), for someone signed in but in no league:
 * the invite code field. It stays after joining, to show where they joined and a
 * way there. Nothing for visitors signed out or already in a league. Record match
 * points here for them (#339), so the line under the heading says why.
 */
export default function JoinLeaguePrompt() {
  const { enabled, user, refresh } = useAccount();
  const [joined, setJoined] = useState(false);
  if (!enabled || !user || (user.memberships.length > 0 && !joined)) return null;
  return (
    <section
      aria-labelledby="join-league-heading"
      // No card on phones, like the table below it (design-principles, Mobile first §3): a rule divides them.
      className="flex flex-col gap-3 border-b border-border pb-6 md:rounded-2xl md:border md:bg-card md:p-4 xl:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="join-league-heading" className="text-base font-semibold text-foreground">
          Join a league
        </h2>
        <p id={JOIN_WHY_ID} className="text-sm text-muted-foreground">
          You record matches in a league. Ask someone in one for its invite code.
        </p>
      </div>
      <JoinLeagueForm
        user={user}
        describedBy={JOIN_WHY_ID}
        onJoined={async () => {
          setJoined(true);
          await refresh();
        }}
      />
    </section>
  );
}
