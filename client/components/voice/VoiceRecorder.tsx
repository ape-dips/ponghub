"use client";

import { useMemo } from "react";
import { Mic } from "lucide-react";
import MatchResultForm from "@/app/match/report/MatchResultForm";
import { useWakeLock } from "@/components/tournament/display/useLiveTournament";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { MmrConfig, Player } from "@/lib/types";
import type { VoiceProposal } from "@/lib/voice/parseMatchUtterance";
import { ListeningScreen } from "./ListeningScreen";
import { ProposalCard } from "./ProposalCard";
import { SavedLine } from "./SavedLine";
import { useVoiceFlow, type Phase } from "./useVoiceFlow";
import type { RecorderStatus } from "./useVoiceRecorder";

type VoiceRecorderProps = { players: Player[]; mmrConfig?: MmrConfig };

const RECORDER_PROBLEMS: Partial<Record<RecorderStatus, string>> = {
  denied: "Microphone access is blocked. Allow it for this site in the browser settings.",
  unsupported: "This browser can't record audio.",
};

function RecordButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="relative flex size-44 flex-col items-center justify-center gap-2 rounded-full bg-primary text-xl font-semibold text-primary-foreground shadow-lg transition-transform focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:opacity-60 sm:size-64"
    >
      <Mic className="size-14" aria-hidden="true" />
      <span>Record</span>
    </button>
  );
}

const editingDefaults = (proposal: VoiceProposal | null) =>
  proposal
    ? { initialPlayerOneId: proposal.winnerId, initialPlayerTwoId: proposal.loserId, initialScores: [proposal.winnerScore, proposal.loserScore] as [number, number] }
    : {};

function Transcript({ phase }: { phase: Phase }) {
  const text = "transcript" in phase ? phase.transcript : null;
  if (!text) return null;
  return <p className="max-w-full break-words text-center text-lg text-muted-foreground">“{text}”</p>;
}

/**
 * The wall tablet: one big button. Say "Aksel slo Marius 11-6" (or several
 * matches in a row), check them while they count down, and they are recorded.
 * Then it's straight back to Record, with Undo for a moment.
 */
export function VoiceRecorder({ players, mmrConfig }: VoiceRecorderProps) {
  useWakeLock();
  const { phase, saved, recorder, record, save, undo, dismissSaved, edit, reset } = useVoiceFlow();
  const names = useMemo(() => new Map(players.map((player) => [player.id, player.name])), [players]);
  const name = (id: number) => names.get(id) ?? "Unknown player";
  const showButton = phase.kind === "ready" || phase.kind === "problem" || phase.kind === "reading";
  const recorderProblem = RECORDER_PROBLEMS[recorder.status];

  return (
    // Centred in the space under the heading: on a portrait tablet the button sits mid-screen, in reach.
    <div className="flex w-full flex-1 flex-col items-center justify-center gap-8 pb-16">
      <ListeningScreen status={recorder.status} level={recorder.level} seconds={recorder.seconds} onStop={recorder.stop} />
      <Transcript phase={phase} />

      {showButton && (
        <>
          <RecordButton disabled={phase.kind === "reading" || recorder.status === "starting"} onClick={record} />
          {saved && (
            <SavedLine key={saved.key} matches={saved.matches} nameOf={name} onUndo={() => undo(saved.matches)} onDone={dismissSaved} />
          )}
          <div className="min-h-16 max-w-xl text-center" aria-live="polite">
            {phase.kind === "reading" ? (
              <p className="text-xl text-muted-foreground">Reading…</p>
            ) : recorderProblem ? (
              <p className="text-lg text-warning">{recorderProblem}</p>
            ) : phase.kind === "problem" ? (
              <>
                <p className="text-xl font-semibold text-warning">{phase.problem.title}</p>
                <p className="mt-1 text-lg text-muted-foreground">{phase.problem.hint}</p>
              </>
            ) : (
              <p className="text-lg text-muted-foreground">
                Say the winner, the loser and the score, or several in a row: “Aksel slo Marius 11-4 og 11-8, Ida slo Siri 11-5”.
              </p>
            )}
          </div>
          {phase.kind === "problem" && (
            <Button type="button" variant="outline" size="lg" className="h-12" onClick={() => edit(null)}>
              Enter by hand
            </Button>
          )}
        </>
      )}

      {phase.kind === "proposal" && (
        <ProposalCard
          key={phase.key}
          proposals={phase.proposals}
          players={players}
          mmrConfig={mmrConfig}
          nameOf={name}
          onSave={(proposals) => save(proposals, phase.transcript)}
          onCancel={reset}
          onEdit={edit}
        />
      )}

      {phase.kind === "saving" && (
        <p className="text-xl text-muted-foreground" role="status">
          {phase.count === 1 ? "Saving…" : `Saving ${phase.count} matches…`}
        </p>
      )}

      <Dialog open={phase.kind === "editing"} onOpenChange={(open) => (open ? undefined : reset())}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto p-5 sm:p-6">
          <DialogTitle>Record match</DialogTitle>
          {phase.kind === "editing" && (
            <MatchResultForm players={players} mmrConfig={mmrConfig} bare {...editingDefaults(phase.proposal)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
