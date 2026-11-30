"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { API_BASE_URL } from "@/lib/config";
import type { Player, Tournament } from "@/lib/types";
import { useAuthGate } from "@/components/auth/useAuthGate";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type CreateTournamentDialogProps = {
  players: Player[];
  currentSeasonId: string;
  onCreated?: (tournament: Tournament) => void;
};

function getPlayerRating(player: Player, currentSeasonId: string): number {
  const currentSeasonStats = player.seasons?.[currentSeasonId];
  if (typeof currentSeasonStats?.finalElo === "number") {
    return Math.round(currentSeasonStats.finalElo);
  }
  const seasonStats = Object.values(player.seasons ?? {});
  return Math.round(Math.max(...seasonStats.map((s) => s.finalElo ?? 1000), 1000));
}

export function CreateTournamentDialog({
  players,
  currentSeasonId,
  onCreated,
}: CreateTournamentDialogProps) {
  const router = useRouter();
  const authPrompt = "Sign in to create tournaments";
  const { ensureAuthenticated, authHeaders, handleUnauthorized } = useAuthGate(authPrompt);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const filteredPlayers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return [...players]
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
      .filter((p) => !normalizedQuery || p.name.toLowerCase().includes(normalizedQuery));
  }, [players, query]);

  const seededPreview = useMemo(() => {
    const ratings = new Map(players.map((p) => [p.id, getPlayerRating(p, currentSeasonId)]));
    return players
      .filter((p) => selectedIds.includes(p.id))
      .sort((a, b) => (ratings.get(b.id) ?? 0) - (ratings.get(a.id) ?? 0));
  }, [players, selectedIds, currentSeasonId]);

  const togglePlayer = (playerId: number) => {
    setSelectedIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId],
    );
  };

  const resetDialog = () => {
    setName("");
    setQuery("");
    setSelectedIds([]);
    setOpen(false);
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error("Enter a tournament name.");
      return;
    }
    if (selectedIds.length < 2) {
      toast.error("Select at least two participants.");
      return;
    }
    if (!ensureAuthenticated(authPrompt)) return;

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/tournaments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          name: name.trim(),
          participantIds: seededPreview.map((p) => p.id),
        }),
      });

      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not create tournament");
      }

      const tournament = (await response.json()) as Tournament;
      toast.success(`Created ${tournament.name}`);
      onCreated?.(tournament);
      resetDialog();
      router.push(`/tournament/${tournament.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create tournament");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">+ New Tournament</Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col overflow-hidden border-border bg-muted/30 p-0">
        <div className="grid min-h-0 flex-1 md:grid-cols-[1.4fr_1fr]">
          {/* Left column */}
          <div className="flex flex-col gap-5 overflow-hidden border-b border-border p-6 md:border-b-0 md:border-r">
            <DialogHeader className="shrink-0 space-y-2 text-left">
              <DialogTitle>Create a Tournament</DialogTitle>
            </DialogHeader>

            <div className="shrink-0 space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="tournament-name">
                Tournament Name
              </label>
              <Input
                id="tournament-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Office Spring Open"
                autoFocus
              />
            </div>

            <div className="shrink-0 space-y-2">
              <label className="text-sm font-medium text-foreground" htmlFor="tournament-player-filter">
                Filter Players
              </label>
              <Input
                id="tournament-player-filter"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name"
              />
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="flex shrink-0 items-center justify-between">
                <p className="text-sm font-medium text-foreground">Participants</p>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  {selectedIds.length} selected
                </p>
              </div>
              <div role="group" aria-label="Players" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-2xl border border-border bg-card p-3">
                {filteredPlayers.map((player) => {
                  const isSelected = selectedIds.includes(player.id);
                  return (
                    <button
                      key={player.id}
                      type="button"
                      role="checkbox"
                      aria-checked={isSelected}
                      onClick={() => togglePlayer(player.id)}
                      className={`flex shrink-0 items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-muted/30 text-foreground hover:border-border hover:bg-muted"
                      }`}
                    >
                      <span className="font-medium">{player.name}</span>
                      <span className={`text-xs ${isSelected ? "text-primary-foreground" : "text-muted-foreground"}`}>
                        ELO {getPlayerRating(player, currentSeasonId)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right column */}
          <div className="flex flex-col gap-5 overflow-hidden p-6">
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <p className="shrink-0 text-xs font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                Seed Preview
              </p>
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-2xl border border-border bg-card p-4">
                {seededPreview.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No players selected.</p>
                ) : (
                  seededPreview.map((player, i) => (
                    <div
                      key={player.id}
                      className="flex shrink-0 items-center justify-between rounded-xl bg-muted/30 px-3 py-2"
                    >
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
                          Seed {i + 1}
                        </p>
                        <p className="font-medium text-foreground">{player.name}</p>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        ELO {getPlayerRating(player, currentSeasonId)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <DialogFooter className="shrink-0 flex-col gap-2 border-t border-border pt-5 sm:flex-col sm:space-x-0">
              <Button variant="outline" onClick={resetDialog} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button onClick={handleCreate} disabled={isSubmitting}>
                {isSubmitting ? "Creating…" : "Create Tournament"}
              </Button>
            </DialogFooter>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
