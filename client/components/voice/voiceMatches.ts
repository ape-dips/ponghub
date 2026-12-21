import { readErrorMessage } from "@/lib/responseError";
import type { CreateMatchRequest, Match } from "@/lib/types";
import type { VoiceProposal } from "@/lib/voice/parseMatchUtterance";

export type Outcome = { ok: true; match: Match } | { ok: false; unauthorized: boolean; message: string };

/** Records one heard match with POST /matches of the league whose API is `api`, winner first. */
export async function postMatch(api: string, proposal: VoiceProposal, authHeaders: Record<string, string>): Promise<Outcome> {
  const payload: CreateMatchRequest = {
    playerOneId: proposal.winnerId,
    playerTwoId: proposal.loserId,
    winnerId: proposal.winnerId,
    scores: [proposal.winnerScore, proposal.loserScore],
  };
  try {
    const response = await fetch(`${api}/matches`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify(payload),
    });
    if (response.status === 401) return { ok: false, unauthorized: true, message: "Sign in to record matches." };
    if (!response.ok) return { ok: false, unauthorized: false, message: await readErrorMessage(response, "Try again.") };
    return { ok: true, match: (await response.json()) as Match };
  } catch (error) {
    console.error("Could not record match", error);
    return { ok: false, unauthorized: false, message: "Check the connection and try again." };
  }
}

/** Deletes matches newest first. Resolves to how many were removed before anything went wrong. */
export async function deleteMatches(
  api: string,
  matches: Match[],
  authHeaders: Record<string, string>,
): Promise<{ removed: number; unauthorized: boolean; message: string | null }> {
  let removed = 0;
  for (const match of [...matches].reverse()) {
    try {
      const response = await fetch(`${api}/matches/${match.id}`, { method: "DELETE", headers: authHeaders });
      if (response.status === 401) return { removed, unauthorized: true, message: null };
      if (!response.ok) return { removed, unauthorized: false, message: await readErrorMessage(response, "Try again.") };
      removed++;
    } catch (error) {
      console.error("Could not remove match", error);
      return { removed, unauthorized: false, message: "Check the connection and try again." };
    }
  }
  return { removed, unauthorized: false, message: null };
}
