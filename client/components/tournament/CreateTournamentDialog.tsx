"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/auth/AuthContext";
import { API_BASE_URL } from "@/lib/config";
import type { Player } from "@/lib/types";

function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

type CreateTournamentDialogProps = {
  players: Player[];
  currentSeasonId: string;
  onClose: () => void;
};

export function CreateTournamentDialog({
  players,
  currentSeasonId,
  onClose,
}: CreateTournamentDialogProps) {
  const { token } = useAuth();
  const router = useRouter();

  const [name, setName] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sort players by ELO descending for the checklist
  const sortedPlayers = useMemo(() => {
    return [...players].sort((a, b) => {
      const eloA = a.seasons?.[currentSeasonId]?.finalElo ?? 0;
      const eloB = b.seasons?.[currentSeasonId]?.finalElo ?? 0;
      return eloB - eloA;
    });
  }, [players, currentSeasonId]);

  const toggle = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Seeding preview: selected players sorted by ELO
  const seededPlayers = useMemo(() => {
    return sortedPlayers.filter((p) => selectedIds.has(p.id));
  }, [sortedPlayers, selectedIds]);

  const N = seededPlayers.length;
  const byes = N > 0 ? nextPowerOfTwo(N) - N : 0;

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error("Please enter a tournament name");
      return;
    }
    if (selectedIds.size < 2) {
      toast.error("Select at least 2 players");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/tournaments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "X-Ponghub-Token": token } : {}),
        },
        body: JSON.stringify({
          name: name.trim(),
          participantIds: seededPlayers.map((p) => p.id),
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to create tournament");
      }

      const tournament = (await response.json()) as { id: string };
      toast.success("Tournament created!");
      onClose();
      router.push(`/tournament/${tournament.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create tournament");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg p-8">
        <DialogHeader>
          <DialogTitle>Create Tournament</DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Name */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-zinc-700">Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Office Spring 2026"
              autoFocus
            />
          </div>

          {/* Player checklist */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-zinc-700">
              Participants{selectedIds.size > 0 && ` (${selectedIds.size} selected)`}
            </label>
            <div className="rounded-lg border border-zinc-200 divide-y divide-zinc-100 max-h-56 overflow-y-auto">
              {sortedPlayers.map((player) => {
                const elo = player.seasons?.[currentSeasonId]?.finalElo ?? null;
                const checked = selectedIds.has(player.id);
                return (
                  <label
                    key={player.id}
                    className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-zinc-50 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(player.id)}
                      className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
                    />
                    <span className="flex-1 text-sm font-medium text-zinc-800">{player.name}</span>
                    {elo !== null && (
                      <span className="text-xs text-zinc-400 tabular-nums">{elo} ELO</span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          {/* Seeding preview */}
          {seededPlayers.length >= 2 && (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-1">
              <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">
                Seeding preview
              </p>
              {seededPlayers.map((player, i) => {
                const seed = i + 1;
                const getsBye = seed <= byes;
                const elo = player.seasons?.[currentSeasonId]?.finalElo ?? null;
                return (
                  <div key={player.id} className="flex items-center gap-2 text-sm">
                    <span className="w-5 text-zinc-400 text-xs font-mono">{seed}.</span>
                    <span className="font-medium text-zinc-800 flex-1">{player.name}</span>
                    {elo !== null && (
                      <span className="text-xs text-zinc-400">{elo} ELO</span>
                    )}
                    {getsBye && (
                      <span className="text-xs text-emerald-600 font-medium">BYE</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={!name.trim() || selectedIds.size < 2 || isSubmitting}
          >
            {isSubmitting ? "Creating..." : "Create →"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
