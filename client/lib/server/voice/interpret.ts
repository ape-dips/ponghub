import "server-only";

import type { PlayerIdentity } from "@/lib/types";
import { parseMatchUtterance, type UtteranceProblem, type VoiceProposal } from "@/lib/voice/parseMatchUtterance";
import { llmConfig } from "./config";
import { interpretWithLlm } from "./interpretWithLlm";

/** A match to record, and who read it: the rules, or the LLM fallback. */
export type Proposal = VoiceProposal & { source: "rules" | "llm" };

export type Interpretation = {
  transcript: string;
  /** The matches said, in order: one, or several said in one go. Empty when reason is set. */
  proposals: Proposal[];
  /** Why there are no proposals. silence: the recording had no words in it. */
  reason: UtteranceProblem | "silence" | null;
};

/**
 * The rules read the plain one-match sentences ("Aksel slo Marius 11-6") for
 * free and instantly. What they can't read, including several matches in one
 * go, goes to the LLM when one is set up. A failing LLM is logged and treated
 * as "couldn't read it", with the rules' reason.
 */
export async function interpretTranscript(transcript: string, players: PlayerIdentity[]): Promise<Interpretation> {
  const parsed = parseMatchUtterance(transcript, players);
  if (parsed.ok) return { transcript, proposals: [{ ...parsed.proposal, source: "rules" }], reason: null };

  const config = llmConfig();
  if (config) {
    try {
      const matches = await interpretWithLlm(config, transcript, players);
      if (matches) return { transcript, proposals: matches.map((match) => ({ ...match, source: "llm" })), reason: null };
    } catch (error) {
      console.error("LLM fallback failed", error);
    }
  }
  return { transcript, proposals: [], reason: parsed.reason };
}
