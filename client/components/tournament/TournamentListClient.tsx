"use client";

import { TournamentCard } from "@/components/tournament/TournamentCard";
import { CreateTournamentDialog } from "@/components/tournament/CreateTournamentDialog";
import type { Tournament, Player } from "@/lib/types";

type TournamentListClientProps = {
  initialTournaments: Tournament[];
  players: Player[];
  currentSeasonId: string;
};

export function TournamentListClient({ initialTournaments, players, currentSeasonId }: TournamentListClientProps) {
  const playerIdentities = players.map((p) => ({ id: p.id, name: p.name }));
  const active = initialTournaments.filter((t) => t.status === "active");
  const completed = initialTournaments.filter((t) => t.status !== "active");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {initialTournaments.length > 0 && `${initialTournaments.length} tournament${initialTournaments.length === 1 ? "" : "s"}`}
        </p>
        <CreateTournamentDialog players={players} currentSeasonId={currentSeasonId} />
      </div>

      {initialTournaments.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border py-16 text-center">
          <p className="text-muted-foreground">No tournaments yet.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {[...active, ...completed].map((tournament) => (
            <li key={tournament.id} className="min-w-0">
              <TournamentCard tournament={tournament} players={playerIdentities} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
