"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { useLeagueApi } from "@/components/league/useLeague";
import { defaultGroupCount, maxGroupCount } from "@/lib/tournamentGroups";
import type { CreateTournamentRequest, Player, Tournament, TournamentFormats, TournamentKind } from "@/lib/types";
import { useAuthGate } from "@/components/auth/useAuthGate";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { groupProblem } from "./bracket";
import { CreatePreview, GroupOptions } from "./CreatePreview";
import { ParticipantPicker } from "./ParticipantPicker";
import { Segmented } from "./Segmented";
import { STANDARD_FORMATS, SeriesLengthsFields } from "./SeriesLengths";
import { useLeagueHref } from "@/components/league/useLeague";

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

const sectionLabel = "text-sm font-medium text-foreground";

export function CreateTournamentDialog({ players, currentSeasonId, onCreated }: CreateTournamentDialogProps) {
  const api = useLeagueApi();
  const toHref = useLeagueHref();
  const router = useRouter();
  const authPrompt = "Sign in to create tournaments";
  const { ensureAllowed, authHeaders, handleUnauthorized } = useAuthGate(authPrompt);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [kind, setKind] = useState<TournamentKind>("knockout");
  const [pickedGroups, setPickedGroups] = useState<number | null>(null);
  const [advance, setAdvance] = useState<1 | 2>(2);
  const [anyOrder, setAnyOrder] = useState(false);
  const [formats, setFormats] = useState<TournamentFormats | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const rating = (player: Player) => getPlayerRating(player, currentSeasonId);
  const seeded = useMemo(() => {
    const ratings = new Map(players.map((p) => [p.id, getPlayerRating(p, currentSeasonId)]));
    return players
      .filter((p) => selectedIds.includes(p.id))
      .sort((a, b) => (ratings.get(b.id) ?? 0) - (ratings.get(a.id) ?? 0));
  }, [players, selectedIds, currentSeasonId]);
  // Follows the player count (ceil(n / 4)) until the organiser picks a number.
  const groups = Math.min(Math.max(pickedGroups ?? defaultGroupCount(seeded.length), 1), maxGroupCount(seeded.length));

  const togglePlayer = (playerId: number) => {
    setSelectedIds((prev) => (prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]));
  };

  const resetDialog = () => {
    setName("");
    setSelectedIds([]);
    setKind("knockout");
    setPickedGroups(null);
    setAdvance(2);
    setAnyOrder(false);
    setFormats(null);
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
    const problem = kind === "groups" ? groupProblem(seeded.length, groups, advance) : null;
    if (problem) {
      toast.error(problem);
      return;
    }
    if (!ensureAllowed("tournament.create", authPrompt)) return;

    setIsSubmitting(true);
    try {
      const body: CreateTournamentRequest = {
        name: name.trim(),
        participantIds: seeded.map((p) => p.id),
        ...(kind === "groups" ? { kind, groupCount: groups, advancePerGroup: advance, ...(anyOrder ? { anyOrder } : {}) } : {}),
        ...(formats ? { formats } : {}),
      };
      const response = await fetch(`${api}/tournaments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(body),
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
      router.push(toHref(`/tournament/${tournament.id}`));
    } catch (error) {
      toast.error("Could not create tournament", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="h-11 gap-1.5 lg:h-10">
          <Plus className="size-4" aria-hidden="true" />
          New tournament
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl flex-col overflow-hidden p-0">
        <div className="shrink-0 px-5 pb-3 pt-5 sm:px-6">
          <DialogTitle className="pr-8">New tournament</DialogTitle>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6 md:grid md:grid-cols-2 md:gap-6">
          <div className="space-y-5">
            <div className="space-y-2">
              <label className={sectionLabel} htmlFor="tournament-name">Name</label>
              <Input id="tournament-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Office Spring Open…" />
            </div>
            <div className="space-y-2">
              <span className={`block ${sectionLabel}`}>Format</span>
              <Segmented
                label="Format"
                value={kind}
                onChange={(v) => {
                  setKind(v as TournamentKind);
                  // The stages differ by kind (a knockout has no group matches).
                  if (formats) setFormats(STANDARD_FORMATS(v as TournamentKind));
                }}
                options={[
                  { value: "knockout", label: "Knockout" },
                  { value: "groups", label: "Groups + knockout" },
                ]}
              />
            </div>
            {kind === "groups" && (
              <>
                <GroupOptions players={seeded.length} groups={groups} advance={advance} onGroups={setPickedGroups} onAdvance={setAdvance} />
                <div className="space-y-2">
                  <span className={`block ${sectionLabel}`}>Group matches</span>
                  <Segmented
                    label="Group matches"
                    value={anyOrder ? "any" : "rounds"}
                    onChange={(v) => setAnyOrder(v === "any")}
                    options={[
                      { value: "rounds", label: "In rounds" },
                      { value: "any", label: "Any order" },
                    ]}
                  />
                  <p className="text-sm text-muted-foreground">
                    {anyOrder ? "Players play their group matches whenever both have time." : "Up next lists who plays next, round by round."}
                  </p>
                </div>
              </>
            )}
            <div className="space-y-2">
              <span className={`block ${sectionLabel}`}>Series length</span>
              <SeriesLengthsFields kind={kind} value={formats} onChange={setFormats} />
            </div>
            <ParticipantPicker players={players} selectedIds={selectedIds} rating={rating} onToggle={togglePlayer} />
          </div>

          <div className="mt-6 space-y-2 md:mt-0">
            <p className={sectionLabel}>{kind === "groups" ? "Groups" : "Seeds"}</p>
            <CreatePreview seeded={seeded} rating={rating} kind={kind} groups={groups} advance={advance} />
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-[auto_1fr] gap-2 border-t border-border px-5 py-3 sm:flex sm:justify-end sm:px-6">
          <Button variant="ghost" className="h-11 lg:h-10" onClick={resetDialog} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button className="h-11 lg:h-10" onClick={handleCreate} disabled={isSubmitting}>
            {isSubmitting ? "Creating…" : "Create tournament"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
