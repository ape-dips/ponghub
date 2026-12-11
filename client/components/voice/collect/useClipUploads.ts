"use client";

import { useState } from "react";
import { useAuthGate } from "@/components/auth/useAuthGate";

export type ClipUpload = { wav: Blob; session: string; expected: string };

/**
 * Sends each reading to /backend/voice/collect in the background, so the next
 * result shows at once. Failed ones are kept for retry().
 */
export function useClipUploads() {
  const { ensureAllowed, authHeaders, handleUnauthorized } = useAuthGate("Sign in to collect clips");
  const [pending, setPending] = useState(0);
  const [saved, setSaved] = useState(0);
  const [failed, setFailed] = useState<ClipUpload[]>([]);

  const send = async (clip: ClipUpload) => {
    setPending((count) => count + 1);
    const query = new URLSearchParams({ session: clip.session, expected: clip.expected });
    try {
      const response = await fetch(`/backend/voice/collect?${query}`, {
        method: "POST",
        headers: { "Content-Type": "audio/wav", ...authHeaders },
        body: clip.wav,
      });
      if (response.status === 401) handleUnauthorized();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setSaved((count) => count + 1);
    } catch {
      setFailed((clips) => [...clips, clip]);
    } finally {
      setPending((count) => count - 1);
    }
  };

  const retry = () => {
    const clips = failed;
    setFailed([]);
    clips.forEach((clip) => void send(clip));
  };

    // The collect route takes what recording a match takes.
  const ensureCanUpload = () => ensureAllowed("match.record");

  return { send, retry, pending, saved, failed: failed.length, ensureCanUpload };
}
