"use client";

import { useState } from "react";
import { Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { Tournament, TournamentMatch } from "@/lib/types";
import { roundShortName } from "./bracket";
import { useTournamentCopy } from "./copy";

export function StatusBadge({ status }: { status: Tournament["status"] }) {
  const active = status === "active";
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        active ? "bg-win/15 text-win" : "bg-muted text-muted-foreground"
      }`}
    >
      {active ? "Active" : "Completed"}
    </span>
  );
}

/** The answer once it's over: who won. */
export function ChampionBanner({ name }: { name: string }) {
  const { champion } = useTournamentCopy();
  return (
    <section aria-label={champion} className="flex items-center gap-4 rounded-xl border border-primary bg-card px-4 py-4 sm:px-6">
      <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground sm:size-14">
        <Trophy className="size-6 sm:size-7" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{champion}</p>
        <p className="break-words font-display text-3xl leading-tight tracking-wide text-highlight sm:text-4xl">{name}</p>
      </div>
    </section>
  );
}

/** Shown once, right after the final is recorded. */
export function ChampionDialog({ name, tournamentName, onClose }: { name: string; tournamentName: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-sm overflow-hidden p-0">
        <div className="flex flex-col items-center gap-5 px-6 pb-6 pt-10 text-center">
          <div className="flex size-20 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Trophy className="size-10" aria-hidden="true" />
          </div>
          <div className="min-w-0 max-w-full">
            <DialogTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Champion</DialogTitle>
            <p className="mt-2 break-words font-display text-4xl leading-tight tracking-wide text-highlight">{name}</p>
            <p className="mt-1 break-words text-sm text-muted-foreground">{tournamentName}</p>
          </div>
          <Button className="h-11 w-full" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type UpNextProps = {
  matches: TournamentMatch[];
  names: Map<number, string>;
  canRecord: boolean;
  onOpen: (match: TournamentMatch) => void;
  /** Knockout rounds in the bracket, to name a knockout match's round. */
  totalRounds: number;
};

function UpNextRow({ match, names, totalRounds }: Omit<UpNextProps, "matches" | "canRecord" | "onOpen"> & { match: TournamentMatch }) {
  const { thirdPlace } = useTournamentCopy();
  const [one, two] = [match.playerOneId, match.playerTwoId].map((id) => (id === null ? "TBD" : (names.get(id) ?? "Unknown")));
  const where = match.groupId ? `Group ${match.groupId}` : match.thirdPlace ? thirdPlace[1] : roundShortName(match.round, totalRounds);
  return (
    <>
      <span title={one} className="min-w-0 truncate text-right text-foreground">{one}</span>
      <span className="text-xs text-muted-foreground">v</span>
      <span title={two} className="min-w-0 truncate text-foreground">{two}</span>
      <span className="text-right text-xs text-muted-foreground">{where}</span>
    </>
  );
}

/** Who's at the tables next: matches that can be played now, nobody twice. One line each. */
export function UpNext({ matches, names, canRecord, onOpen, totalRounds }: UpNextProps) {
  if (matches.length === 0) return null;
  const row =
    "grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_4rem] items-center gap-2 px-3 text-left text-base lg:min-h-10 lg:text-sm";
  return (
    <section aria-labelledby="up-next" className="space-y-3">
      <h2 id="up-next" className="font-display text-2xl tracking-wide text-foreground sm:text-3xl">Up next</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card lg:max-w-2xl">
        {matches.map((match) => (
          <li key={match.id}>
            {canRecord ? (
              <button
                type="button"
                onClick={() => onOpen(match)}
                className={`${row} transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
              >
                <UpNextRow match={match} names={names} totalRounds={totalRounds} />
              </button>
            ) : (
              <div className={row}>
                <UpNextRow match={match} names={names} totalRounds={totalRounds} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

type DeleteProps = { name: string; onDelete: () => Promise<boolean> };

export function DeleteTournament({ name, onDelete }: DeleteProps) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const confirm = async () => {
    setDeleting(true);
    if (!(await onDelete())) {
      setDeleting(false);
      setOpen(false);
    }
  };
  return (
    <>
      <Button
        variant="ghost"
        className="h-11 text-destructive hover:bg-destructive/10 hover:text-destructive lg:h-10"
        onClick={() => setOpen(true)}
      >
        Delete tournament
      </Button>
      {open && (
        <Dialog open onOpenChange={(next) => !next && !deleting && setOpen(false)}>
          <DialogContent className="w-[calc(100%-2rem)] max-w-sm space-y-4 p-6">
            <DialogTitle>Delete tournament?</DialogTitle>
            <p className="break-words text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{name}</span> will be permanently deleted. This cannot be undone.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" className="h-11 sm:h-10" onClick={() => setOpen(false)} disabled={deleting}>
                Cancel
              </Button>
              <Button variant="destructive" className="h-11 sm:h-10" onClick={confirm} disabled={deleting}>
                {deleting ? "Deleting…" : "Delete"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
