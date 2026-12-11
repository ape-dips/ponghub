"use client";

import { useEffect, useRef } from "react";
import { Check, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Match } from "@/lib/types";

/** How long Undo stays after a recording is saved. */
export const UNDO_MS = 10_000;

function describe(match: Match, nameOf: (id: number) => string): string {
  const loserId = match.playerIds.find((id) => id !== match.winnerId) ?? match.playerIds[1];
  const [high, low] = [Math.max(...match.scores), Math.min(...match.scores)];
  return `${nameOf(match.winnerId)} ${high}–${low} ${nameOf(loserId)}`;
}

type SavedLineProps = { matches: Match[]; nameOf: (id: number) => string; onUndo: () => void; onDone: () => void };

/** What the last recording saved, next to the Record button, with Undo for a while. */
export function SavedLine({ matches, nameOf, onUndo, onDone }: SavedLineProps) {
  const latestOnDone = useRef(onDone);
  useEffect(() => {
    latestOnDone.current = onDone;
  });
  useEffect(() => {
    const done = setTimeout(() => latestOnDone.current(), UNDO_MS);
    return () => clearTimeout(done);
  }, []);

  return (
    <div className="flex w-full max-w-xl items-center gap-3 rounded-xl border border-border bg-card py-2 pl-4 pr-2">
      <Check className="size-6 shrink-0 text-win" aria-hidden="true" />
      <p role="status" className="min-w-0 flex-1 break-words text-lg">
        Saved {matches.length === 1 ? describe(matches[0], nameOf) : `${matches.length} matches`}
      </p>
      <Button type="button" variant="outline" size="lg" className="h-12 shrink-0 text-lg" onClick={onUndo}>
        <Undo2 className="size-5" aria-hidden="true" />
        Undo
      </Button>
    </div>
  );
}
