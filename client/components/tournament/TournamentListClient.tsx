"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TournamentCard } from "@/components/tournament/TournamentCard";
import { CreateTournamentDialog } from "@/components/tournament/CreateTournamentDialog";
import { useAuth } from "@/components/auth/AuthContext";
import type { Tournament, Player } from "@/lib/types";

type TournamentListClientProps = {
  initialTournaments: Tournament[];
  players: Player[];
  currentSeasonId: string;
};

export function TournamentListClient({
  initialTournaments,
  players,
  currentSeasonId,
}: TournamentListClientProps) {
  const { status } = useAuth();
  const [showCreate, setShowCreate] = useState(false);

  const playerIdentities = players.map((p) => ({ id: p.id, name: p.name }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-500">
          {initialTournaments.length === 0
            ? "No tournaments yet."
            : `${initialTournaments.length} tournament${initialTournaments.length === 1 ? "" : "s"}`}
        </p>
        {status === "authenticated" && (
          <Button onClick={() => setShowCreate(true)} size="sm">
            + New Tournament
          </Button>
        )}
      </div>

      {initialTournaments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 py-16 text-center">
          <p className="text-zinc-500">No tournaments yet.</p>
          {status === "authenticated" ? (
            <Button
              variant="ghost"
              className="mt-2"
              onClick={() => setShowCreate(true)}
            >
              Create the first one →
            </Button>
          ) : (
            <p className="mt-1 text-sm text-zinc-400">Sign in to create a tournament.</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {initialTournaments.map((tournament) => (
            <TournamentCard
              key={tournament.id}
              tournament={tournament}
              players={playerIdentities}
            />
          ))}
        </div>
      )}

      {showCreate && (
        <CreateTournamentDialog
          players={players}
          currentSeasonId={currentSeasonId}
          onClose={() => setShowCreate(false)}
        />
      )}
    </div>
  );
}
