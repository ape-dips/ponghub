"use client";

import { useState } from "react";
import MatchResultForm from "@/app/match/report/MatchResultForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { MmrConfig, Player } from "@/lib/types";
import type { VoiceProposal } from "@/lib/voice/parseMatchUtterance";
import { choosePlayer, needsChoice, type Side } from "@/lib/voice/playerChoices";
import { BatchList, SingleResult } from "./ProposalRows";
import { useCountdown } from "./useCountdown";

/** One match saves itself after this long; each extra match in a batch adds a second to check it. */
export const COUNTDOWN_MS = 5_000;
const PER_EXTRA_MATCH_MS = 1_000;

type ProposalCardProps = {
  proposals: VoiceProposal[];
  players: Player[];
  mmrConfig?: MmrConfig;
  nameOf: (id: number) => string;
  onSave: (proposals: VoiceProposal[]) => void;
  onCancel: () => void;
  /** A single match opens the full match form. */
  onEdit: (proposal: VoiceProposal) => void;
};

/**
 * The matches heard, saving themselves on a countdown. A batch lists every
 * match: tapping a row changes it in the match form, the cross removes it.
 * The countdown pauses while a row is open and stops once the batch changes,
 * so nothing half-checked saves behind someone's back. When only a first name
 * two players share was said ("Morten"), it waits until the user taps which one.
 */
export function ProposalCard({ proposals, players, mmrConfig, nameOf, onSave, onCancel, onEdit }: ProposalCardProps) {
  const [rows, setRows] = useState(proposals);
  const [editing, setEditing] = useState<number | null>(null);
  const [stopped, setStopped] = useState(false);
  const totalMs = COUNTDOWN_MS + PER_EXTRA_MATCH_MS * (proposals.length - 1);
  const asking = rows.some(needsChoice);
  const leftMs = useCountdown(totalMs, !asking && !stopped && editing === null, () => onSave(rows));
  const batch = rows.length > 1;
  const editingRow = editing === null ? null : rows[editing];

  const remove = (index: number) => {
    const rest = rows.filter((_, i) => i !== index);
    if (rest.length === 0) {
      onCancel();
      return;
    }
    setRows(rest);
    setStopped(true);
  };

  const choose = (index: number, side: Side, id: number) => setRows(choosePlayer(rows, index, side, id));

  const replace = (index: number, proposal: VoiceProposal) => {
    setRows(rows.map((row, i) => (i === index ? proposal : row)));
    setEditing(null);
    setStopped(true);
  };

  return (
    <section aria-labelledby="voice-result" className="flex w-full flex-col gap-6">
      <h2 id="voice-result" className="sr-only">
        {batch ? `${rows.length} matches` : "Result"}
      </h2>
      <div className="rounded-2xl border border-border bg-card p-3 sm:p-6">
        {batch ? (
          <BatchList proposals={rows} nameOf={nameOf} onEdit={setEditing} onRemove={remove} onChoose={choose} />
        ) : (
          <div className="p-1 sm:p-0">
            <SingleResult proposal={rows[0]} nameOf={nameOf} onChoose={(side, id) => choose(0, side, id)} />
          </div>
        )}
        {asking ? (
          <p className="mt-4 px-1 text-base text-muted-foreground sm:mt-6" aria-live="polite">
            Tap who played. It saves {Math.round(totalMs / 1000)} s after.
          </p>
        ) : stopped ? (
          <p className="mt-4 px-1 text-base text-muted-foreground sm:mt-6" aria-live="polite">
            {batch ? "Tap a match to change it. Save when the list is right." : "Save when the result is right."}
          </p>
        ) : (
          <>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted sm:mt-6" aria-hidden="true">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-100 ease-linear"
                style={{ width: `${(leftMs / totalMs) * 100}%` }}
              />
            </div>
            <p className="mt-2 px-1 text-base text-muted-foreground" aria-live="polite">
              Saving in <span className="font-stats">{Math.ceil(leftMs / 1000)}</span> s
            </p>
          </>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Button type="button" variant="outline" size="lg" className="h-14 text-lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-14 text-lg"
          disabled={batch && stopped}
          onClick={() => (batch ? setStopped(true) : onEdit(rows[0]))}
        >
          Edit
        </Button>
        <Button type="button" size="lg" className="h-14 text-lg" disabled={asking} onClick={() => onSave(rows)}>
          Save
        </Button>
      </div>

      <Dialog open={editingRow !== null} onOpenChange={(open) => (open ? undefined : setEditing(null))}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto p-5 sm:p-6">
          <DialogTitle>Change match</DialogTitle>
          {editing !== null && editingRow && (
            <MatchResultForm
              players={players}
              mmrConfig={mmrConfig}
              bare
              initialPlayerOneId={editingRow.winnerId}
              initialPlayerTwoId={editingRow.loserId}
              initialScores={[editingRow.winnerScore, editingRow.loserScore]}
              submitLabel="Use this result"
              onSubmitResult={(proposal) => replace(editing, proposal)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
