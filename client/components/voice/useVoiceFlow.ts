"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { useAuthGate } from "@/components/auth/useAuthGate";
import { useLeagueApi } from "@/components/league/useLeague";
import { readErrorMessage } from "@/lib/responseError";
import type { Interpretation } from "@/lib/server/voice/interpret";
import type { Match } from "@/lib/types";
import type { VoiceProposal } from "@/lib/voice/parseMatchUtterance";
import { deleteMatches, postMatch } from "./voiceMatches";
import { useVoiceRecorder, type Recording } from "./useVoiceRecorder";

type Reason = NonNullable<Interpretation["reason"]>;

export type Problem = { title: string; hint: string };

export type Phase =
  | { kind: "ready" }
  | { kind: "reading" }
  | { kind: "proposal"; key: number; transcript: string; proposals: VoiceProposal[] }
  | { kind: "saving"; count: number }
  | { kind: "problem"; transcript: string | null; problem: Problem }
  | { kind: "editing"; proposal: VoiceProposal | null };

/** The matches the last recording saved: shown with Undo next to the Record button for a while. */
export type Saved = { key: number; matches: Match[] };

export const PROBLEMS: Record<Reason, Problem> = {
  silence: { title: "Heard nothing", hint: "Tap Record and say the result." },
  players: { title: "Could not tell who played", hint: "Say both names as they are on the Leaderboard." },
  score: { title: "Could not hear one score", hint: "Say the score of each match, like 11-6." },
  "invalid-score": { title: "That score can't end a match", hint: "The winner needs 11 points and a two-point lead." },
};

/** The microphone sent pure silence: say so, or people keep talking into a muted mic. */
const MUTED: Problem = { title: "The microphone is muted", hint: "It recorded nothing at all. Turn it on and tap Record again." };

const TOAST = { duration: 2500, className: "text-base" };

/**
 * Speak, check, save: record what was said, send it to /backend/voice (the
 * league's own inside a league), show the matches heard on a countdown, then
 * record them in order with POST /backend/matches and go straight back to
 * Record. Undo removes the lot.
 */
export function useVoiceFlow() {
  const { ensureAllowed, authHeaders, handleUnauthorized } = useAuthGate("Sign in to record matches");
  // The league's own API (#301): its players are the names to hear, its matches the ones saved.
  const api = useLeagueApi();
  const [phase, setPhase] = useState<Phase>({ kind: "ready" });
  const [saved, setSaved] = useState<Saved | null>(null);
  // A fresh key per result remounts its card (restarting the countdown) and per save restarts Undo's timer.
  const keys = useRef(0);
  const nextKey = () => ++keys.current;

  const fail = (title: string, hint: string, transcript: string | null = null) =>
    setPhase({ kind: "problem", transcript, problem: { title, hint } });

  const interpret = async (recording: Recording) => {
    if (!recording.heardSpeech) {
      setPhase({ kind: "problem", transcript: null, problem: recording.muted ? MUTED : PROBLEMS.silence });
      return;
    }
    setPhase({ kind: "reading" });
    try {
      const response = await fetch(`${api}/voice`, {
        method: "POST",
        headers: { "Content-Type": "audio/wav", ...authHeaders },
        body: recording.wav,
      });
      if (response.status === 401) {
        handleUnauthorized();
        setPhase({ kind: "ready" });
        return;
      }
      if (!response.ok) {
        fail("Could not read the recording", await readErrorMessage(response, "Try again."));
        return;
      }
      const result = (await response.json()) as Interpretation;
      if (result.proposals.length > 0) {
        setPhase({ kind: "proposal", key: nextKey(), transcript: result.transcript, proposals: result.proposals });
      } else {
        setPhase({ kind: "problem", transcript: result.transcript || null, problem: PROBLEMS[result.reason ?? "players"] });
      }
    } catch (error) {
      console.error("Could not read the recording", error);
      fail("Could not read the recording", "Check the connection and try again.");
    }
  };

  const recorder = useVoiceRecorder((recording) => void interpret(recording));

  const record = () => {
    setSaved(null);
    if (!ensureAllowed("match.record")) return;
    setPhase({ kind: "ready" });
    void recorder.start();
  };

  const keep = (matches: Match[]) => setSaved(matches.length > 0 ? { key: nextKey(), matches } : null);

  const save = async (proposals: VoiceProposal[], transcript: string) => {
    setPhase({ kind: "saving", count: proposals.length });
    const matches: Match[] = [];
    for (const [i, proposal] of proposals.entries()) {
      const outcome = await postMatch(api, proposal, authHeaders);
      if (outcome.ok) {
        matches.push(outcome.match);
        continue;
      }
      keep(matches);
      if (outcome.unauthorized) {
        handleUnauthorized();
        setPhase({ kind: "proposal", key: nextKey(), transcript, proposals: proposals.slice(i) });
      } else {
        const done = matches.length > 0 ? `${matches.length} of ${proposals.length} saved. ` : "";
        fail("Could not record match", `${done}${outcome.message}`, transcript);
      }
      return;
    }
    keep(matches);
    setPhase({ kind: "ready" });
  };

  const undo = async (matches: Match[]) => {
    setSaved(null);
    const { removed, unauthorized, message } = await deleteMatches(api, matches, authHeaders);
    if (unauthorized) handleUnauthorized();
    if (removed === matches.length) {
      toast.success(removed === 1 ? "Match removed" : `${removed} matches removed`, TOAST);
    } else if (message) {
      const done = removed > 0 ? `${removed} of ${matches.length} removed. ` : "";
      toast.error("Could not remove match", { ...TOAST, duration: 4000, description: `${done}${message}` });
    }
  };

  return {
    phase,
    saved,
    recorder,
    record,
    save: (proposals: VoiceProposal[], transcript: string) => void save(proposals, transcript),
    undo: (matches: Match[]) => void undo(matches),
    dismissSaved: () => setSaved(null),
    edit: (proposal: VoiceProposal | null) => setPhase({ kind: "editing", proposal }),
    reset: () => setPhase({ kind: "ready" }),
  };
}
