"use client";

import { TournamentCard } from "@/components/tournament/TournamentCard";
import { CreateTournamentDialog } from "@/components/tournament/CreateTournamentDialog";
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
  const playerIdentities = players.map((p) => ({ id: p.id, name: p.name }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        {initialTournaments.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {`${initialTournaments.length} tournament${initialTournaments.length === 1 ? "" : "s"}`}
          </p>
        )}
        <CreateTournamentDialog
          players={players}
          currentSeasonId={currentSeasonId}
        />
      </div>

      {initialTournaments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/30 py-16 text-center">
          <p className="text-muted-foreground">No tournaments yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">Create the first one above.</p>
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
    </div>
  );
}
