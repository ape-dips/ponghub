import "server-only";

import { randomUUID } from "node:crypto";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PlayerIdentity } from "@/lib/types";
import type { Interpretation } from "./interpret";

/**
 * Local only: with PONGHUB_VOICE_CLIPS_DIR set, every recording is kept as a
 * WAV file and a line in log.jsonl with what was heard and read. That is how
 * real voices become clips for `pnpm voice:eval`. Ignored on Vercel.
 */
export async function saveClip(audio: Blob, result: Interpretation, players: PlayerIdentity[]): Promise<void> {
  const dir = (process.env.PONGHUB_VOICE_CLIPS_DIR ?? "").trim();
  if (!dir || process.env.VERCEL) return;
  try {
    const at = new Date().toISOString();
    const file = `${at.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 6)}.wav`;
    const nameOf = new Map(players.map((player) => [player.id, player.name]));
    const read = result.proposals.length
      ? result.proposals
          .map((p) => `${nameOf.get(p.winnerId)} ${p.winnerScore}-${p.loserScore} ${nameOf.get(p.loserId)} (${p.source})`)
          .join("; ")
      : null;
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, file), new Uint8Array(await audio.arrayBuffer()));
    await appendFile(path.join(dir, "log.jsonl"), `${JSON.stringify({ file, at, transcript: result.transcript, read, reason: result.reason })}\n`);
  } catch (error) {
    console.error("Could not save the voice clip", error);
  }
}
