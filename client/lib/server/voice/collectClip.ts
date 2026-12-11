import "server-only";

import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/** The folder clips go to, or null when collecting is off: no PONGHUB_VOICE_CLIPS_DIR, or on Vercel. */
export function clipsDir(): string | null {
  const dir = (process.env.PONGHUB_VOICE_CLIPS_DIR ?? "").trim();
  return dir && !process.env.VERCEL ? dir : null;
}

/** Letters and digits, the rest as single dashes: "Øystein 11-9 Ida" → "øystein-11-9-ida". */
const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

// One save at a time, so two clips arriving together can't overwrite each other's line in expected.json.
let queue: Promise<unknown> = Promise.resolve();

/** session: a random id per reader, from the page. */
export type CollectedClip = { session: string; expected: string };

type LogLine = { session?: string; speaker?: number };

/** The reader's number: the one this session already has, or the next one in the folder. */
async function speakerNumber(logPath: string, session: string): Promise<number> {
  const lines = (await readFile(logPath, "utf8").catch(() => ""))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as LogLine);
  const known = lines.find((line) => line.session === session)?.speaker;
  return known ?? Math.max(0, ...lines.map((line) => line.speaker ?? 0)) + 1;
}

/**
 * Saves a reading from the collection page: the WAV, named after the reader's
 * number and the result ("03-<time>-aksel-11-4-marius.wav"); the result in
 * expected.json, which `pnpm voice:eval` reads; and a line in collect.jsonl
 * with the reader's number and session.
 */
export function collectClip(dir: string, audio: Blob, clip: CollectedClip): Promise<string> {
  const save = async () => {
    const at = new Date().toISOString();
    const logPath = path.join(dir, "collect.jsonl");
    const speaker = await speakerNumber(logPath, clip.session);
    const file = `${String(speaker).padStart(2, "0")}-${at.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 4)}-${slug(clip.expected)}.wav`;
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, file), new Uint8Array(await audio.arrayBuffer()));
    const expectedPath = path.join(dir, "expected.json");
    const expected = JSON.parse(await readFile(expectedPath, "utf8").catch(() => "{}")) as Record<string, string>;
    await writeFile(expectedPath, `${JSON.stringify({ ...expected, [file]: clip.expected }, null, 2)}\n`);
    await appendFile(logPath, `${JSON.stringify({ file, at, speaker, ...clip })}\n`);
    return file;
  };
  const saved = queue.then(save, save);
  queue = saved.catch(() => undefined);
  return saved;
}
