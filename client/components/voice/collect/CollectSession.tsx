"use client";

import { useEffect, useRef, useState } from "react";
import { useWakeLock } from "@/components/tournament/display/useLiveTournament";
import { Button } from "@/components/ui/button";
import { expectedText, makePrompts, type CollectPrompt } from "@/lib/voice/collectPrompts";
import { useVoiceRecorder, type Recording } from "../useVoiceRecorder";
import { PromptView } from "./PromptView";
import { RecordControl } from "./RecordControl";
import { useClipUploads } from "./useClipUploads";

const PER_PERSON = 10;

type Phase =
  /** finished: someone just read their last result, so the screen thanks them. */
  | { kind: "start"; finished: boolean }
  /** session: a random id, so the server can number the reader. No name is asked for. */
  /** notHeard: the last recording was silent; "muted" when the microphone sent nothing at all. */
  | { kind: "reading"; session: string; prompts: CollectPrompt[]; index: number; notHeard: false | "quiet" | "muted" };

const RECORDER_PROBLEMS: Record<string, string> = {
  denied: "Microphone access is blocked. Allow it for this site in the browser settings.",
  unsupported: "This browser can't record audio.",
};

/**
 * Clip collection: people take turns, each reading a run of results one at a
 * time, with nothing but the Space bar. Space starts, Space records, the
 * recording ends by itself after a pause, and the next result shows at once.
 * Nothing is checked: every reading is saved with the result it was meant to
 * say, for `pnpm voice:eval`. Readers are anonymous, numbered by the server.
 */
export function CollectSession({ names }: { names: string[] }) {
  useWakeLock();
  const [phase, setPhase] = useState<Phase>({ kind: "start", finished: false });
  const uploads = useClipUploads();
  const discard = useRef(false);

  const onFinish = (recording: Recording) => {
    if (discard.current) {
      discard.current = false;
      return;
    }
    if (phase.kind !== "reading") return;
    if (!recording.heardSpeech) {
      setPhase({ ...phase, notHeard: recording.muted ? "muted" : "quiet" });
      return;
    }
    const prompt = phase.prompts[phase.index];
    void uploads.send({ wav: recording.wav, session: phase.session, expected: expectedText(prompt.matches) });
    const index = phase.index + 1;
    setPhase(index < phase.prompts.length ? { ...phase, index, notHeard: false } : { kind: "start", finished: true });
  };
  const recorder = useVoiceRecorder(onFinish);
  const busy = recorder.status === "starting" || recorder.status === "listening";

  const begin = () => {
    if (!uploads.ensureAuthenticated()) return;
    const session = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
    setPhase({ kind: "reading", session, prompts: makePrompts(names, PER_PERSON), index: 0, notHeard: false });
  };

  // Space does everything: starts a reader, records and stops. Esc throws a recording away to try again.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && recorder.status === "listening") {
        discard.current = true;
        recorder.stop();
      } else if (event.key === " ") {
        event.preventDefault();
        if (event.repeat) return;
        if (phase.kind === "start") begin();
        else if (recorder.status === "listening") recorder.stop();
        else if (!busy) void recorder.start();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const problem = RECORDER_PROBLEMS[recorder.status];
  const status = uploads.saved + uploads.pending + uploads.failed > 0 && (
    <p className="text-lg text-muted-foreground" role="status">
      {uploads.saved} saved{uploads.pending > 0 ? `, ${uploads.pending} saving` : ""}
      {uploads.failed > 0 ? `, ${uploads.failed} not saved` : ""}
      {uploads.failed > 0 && (
        <Button variant="link" className="text-lg" onClick={uploads.retry}>
          Try again
        </Button>
      )}
    </p>
  );

  if (phase.kind === "start") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        {phase.finished && <p className="font-display text-4xl uppercase tracking-wide sm:text-6xl">Done, thanks</p>}
        <button
          type="button"
          onClick={begin}
          className="rounded-full bg-primary px-12 py-6 text-2xl font-semibold text-primary-foreground shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
        >
          {phase.finished ? "Next person: press Space" : "Press Space to start"}
        </button>
        {status}
      </div>
    );
  }

  const prompt = phase.prompts[phase.index];
  return (
    <div className="flex w-full flex-col items-center gap-6 sm:gap-8">
      <p className="text-xl text-muted-foreground">
        {phase.index + 1} of {phase.prompts.length}
      </p>
      <PromptView prompt={prompt} />
      <RecordControl
        status={recorder.status}
        level={recorder.level}
        seconds={recorder.seconds}
        onStart={() => void recorder.start()}
        onStop={recorder.stop}
      />
      {phase.notHeard === "quiet" && <p className="text-xl text-destructive">Nothing was heard. Press Space and try again.</p>}
      {phase.notHeard === "muted" && (
        <p className="text-xl text-destructive">The microphone is muted: it recorded nothing at all. Turn it on, then press Space.</p>
      )}
      {problem && <p className="text-xl text-destructive">{problem}</p>}
      <p className="text-lg text-muted-foreground">It stops by itself after a pause. Esc throws a recording away.</p>
      {status}
    </div>
  );
}
