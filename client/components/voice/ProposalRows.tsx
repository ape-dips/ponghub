import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VoiceProposal } from "@/lib/voice/parseMatchUtterance";
import type { Side } from "@/lib/voice/playerChoices";

type NameOf = (id: number) => string;
/** The user picked who a shared first name ("Morten") meant. */
type OnChoose = (side: Side, id: number) => void;

/**
 * A player's name, or, when only a first name two players share was said,
 * a button for each of them.
 */
function Name({ proposal, side, nameOf, onChoose, className, compact = false }: { proposal: VoiceProposal; side: Side; nameOf: NameOf; onChoose?: OnChoose; className: string; compact?: boolean }) {
  const options = proposal.choices?.[side];
  if (!options || !onChoose) return <span className={cn("min-w-0", className)}>{nameOf(side === "winner" ? proposal.winnerId : proposal.loserId)}</span>;
  return (
    <div role="group" aria-label={`Which ${sideName(proposal, side, nameOf)}`} className="flex min-w-0 flex-col gap-2">
      {options.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => onChoose(side, id)}
          className={cn(
            "min-h-14 rounded-lg border-2 border-dashed border-primary font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:px-3 sm:text-2xl",
            compact ? "px-1.5 text-base" : "px-3 text-lg",
          )}
        >
          {nameOf(id)}
        </button>
      ))}
    </div>
  );
}

/** A side's name, or "Morten?" while it asks which Morten. */
function sideName(proposal: VoiceProposal, side: Side, nameOf: NameOf) {
  const options = proposal.choices?.[side];
  if (options) return `${nameOf(options[0]).split(" ")[0]}?`;
  return nameOf(side === "winner" ? proposal.winnerId : proposal.loserId);
}

export const describeMatch = (proposal: VoiceProposal, nameOf: NameOf) =>
  `${sideName(proposal, "winner", nameOf)} ${proposal.winnerScore}–${proposal.loserScore} ${sideName(proposal, "loser", nameOf)}`;

/** One match: big names either side of the score, readable from across the room. */
export function SingleResult({ proposal, nameOf, onChoose }: { proposal: VoiceProposal; nameOf: NameOf; onChoose?: OnChoose }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-6">
      <Name proposal={proposal} side="winner" nameOf={nameOf} onChoose={onChoose} className="break-words text-2xl font-semibold sm:text-4xl" />
      <span className="font-stats text-3xl text-highlight sm:text-5xl">
        {proposal.winnerScore}–{proposal.loserScore}
      </span>
      <Name proposal={proposal} side="loser" nameOf={nameOf} onChoose={onChoose} className="break-words text-right text-2xl font-semibold sm:text-4xl" />
    </div>
  );
}

type BatchListProps = {
  proposals: VoiceProposal[];
  nameOf: NameOf;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
  onChoose: (index: number, side: Side, id: number) => void;
};

const ROW = "grid min-h-14 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-lg px-2 sm:gap-4 sm:px-3";

/** Several matches, in the order they were said. Tap a row to change it, or remove it. A row asking which player was meant is picked first. */
export function BatchList({ proposals, nameOf, onEdit, onRemove, onChoose }: BatchListProps) {
  return (
    <ol className="flex flex-col divide-y divide-border">
      {proposals.map((proposal, index) => (
        // Rows are positional: there is no reordering, and a removed row takes its index with it.
        <li key={`${index}-${describeMatch(proposal, nameOf)}`} className="flex items-center gap-1 py-1">
          {proposal.choices ? (
            <div className={ROW}>
              <Name proposal={proposal} side="winner" nameOf={nameOf} onChoose={(side, id) => onChoose(index, side, id)} compact className="truncate text-lg font-semibold sm:text-2xl" />
              <span className="font-stats text-xl font-semibold tabular-nums text-highlight sm:text-3xl">
                {proposal.winnerScore}–{proposal.loserScore}
              </span>
              <Name proposal={proposal} side="loser" nameOf={nameOf} onChoose={(side, id) => onChoose(index, side, id)} compact className="truncate text-right text-lg font-semibold sm:text-2xl" />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onEdit(index)}
              className={cn(ROW, "text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring")}
            >
              <span className="min-w-0 truncate text-lg font-semibold sm:text-2xl">{nameOf(proposal.winnerId)}</span>
              <span className="font-stats text-xl font-semibold tabular-nums text-highlight sm:text-3xl">
                {proposal.winnerScore}–{proposal.loserScore}
              </span>
              <span className="min-w-0 truncate text-right text-lg font-semibold sm:text-2xl">{nameOf(proposal.loserId)}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onRemove(index)}
            aria-label={`Remove ${describeMatch(proposal, nameOf)}`}
            className="flex size-14 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="size-6" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ol>
  );
}
