#!/usr/bin/env node
// Which speech-to-text set-up hears our results best? Sends every recorded clip
// through each Azure Speech (and Soniox) configuration, reads the transcript with the app's
// own /backend/voice/interpret (rules, then the LLM if the app has one) and
// scores it against what was said.
//
//   node scripts/voice-eval.mjs [--clips voice-clips] [--app http://localhost:<port>]
//
// --clips: a folder of .wav (or .mp3/.ogg/.flac) clips and an expected.json:
//   { "aksel-1.wav": "Aksel 11-6 Marius" }   (winner, score from the winner's side, loser)
//   "(no match)" means the app should refuse the clip ("Siri slo Morten" with two Mortens).
//   The players must exist in the app the script talks to.
// --app: a running PongHub (default: this worktree's `pnpm dev`).
// The Azure set-ups need AZURE_SPEECH_ENDPOINT and AZURE_SPEECH_KEY, the Soniox one
// SONIOX_API_KEY (in .env.local or the environment). Set-ups without their keys are skipped.
// PONGHUB_SHARED_SECRET signs in to the app (default: the local code).
// Every result also goes to <clips>/eval-results.json, for `pnpm voice:review`.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LOCAL_SHARED_SECRET, currentWorktreeEnv } from "./worktree-env.mjs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const option = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const clipsDir = option("clips", "voice-clips");
const app = option("app", `http://localhost:${currentWorktreeEnv().port}`).replace(/\/$/, "");
const endpoint = (process.env.AZURE_SPEECH_ENDPOINT ?? "").trim().replace(/\/+$/, "");
const key = (process.env.AZURE_SPEECH_KEY ?? "").trim();
const sonioxKey = (process.env.SONIOX_API_KEY ?? "").trim();
// US region. A project in Soniox's EU region has its own keys and uses https://api.eu.soniox.com.
const SONIOX_API = "https://api.soniox.com/v1";

/** The set-ups to compare. Add one to try it. */
const CONFIGS = [
  { name: "nb-NO standard", provider: "azure", definition: { locales: ["nb-NO"] }, phrases: true },
  { name: "nb-NO standard, no phrase list", provider: "azure", definition: { locales: ["nb-NO"] }, phrases: false },
  { name: "MAI-Transcribe-2.5", provider: "azure", definition: { locales: ["nb"], enhancedMode: { enabled: true, model: "MAI-Transcribe-2.5" } }, phrases: true },
  // Soniox's language code for Norwegian is "no". The phrase list goes in as context terms.
  { name: "Soniox stt-async-v6", provider: "soniox", definition: { model: "stt-async-v6", language_hints: ["no"], language_hints_strict: true }, phrases: true },
];

const ready = { azure: Boolean(endpoint && key), soniox: Boolean(sonioxKey) };
if (!ready.azure) console.log("Skipping the Azure set-ups: set AZURE_SPEECH_ENDPOINT and AZURE_SPEECH_KEY to try them.");
if (!ready.soniox) console.log("Skipping Soniox: set SONIOX_API_KEY to try it.");
const configs = CONFIGS.filter((config) => ready[config.provider]);
if (!configs.length) {
  console.error("No speech set-up has its keys.");
  process.exit(1);
}

const expected = JSON.parse(readFileSync(path.join(clipsDir, "expected.json"), "utf8"));
const clips = readdirSync(clipsDir).filter((file) => /\.(wav|mp3|ogg|flac)$/i.test(file) && expected[file]);
if (!clips.length) {
  console.error(`No clips listed in ${clipsDir}/expected.json.`);
  process.exit(1);
}

const login = await fetch(`${app}/backend/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ code: process.env.PONGHUB_SHARED_SECRET || LOCAL_SHARED_SECRET }),
});
const token = login.ok ? (await login.json()).token : null;
const players = await (await fetch(`${app}/backend/players`)).json();
const nameOf = new Map(players.map((p) => [p.id, p.name]));

async function transcribeAzure(file, config) {
  const form = new FormData();
  form.append("audio", new Blob([readFileSync(path.join(clipsDir, file))]), file);
  const definition = { ...config.definition, profanityFilterMode: "None" };
  if (config.phrases) definition.phraseList = { phrases: players.map((p) => p.name) };
  form.append("definition", JSON.stringify(definition));
  const started = performance.now();
  const response = await fetch(`${endpoint}/speechtotext/transcriptions:transcribe?api-version=2025-10-15`, {
    method: "POST",
    headers: { "Ocp-Apim-Subscription-Key": key },
    body: form,
  });
  const ms = Math.round(performance.now() - started);
  if (!response.ok) return { transcript: `[${response.status}] ${(await response.text()).slice(0, 120)}`, ms };
  const body = await response.json();
  return { transcript: (body.combinedPhrases ?? []).map((p) => p.text).join(" ").trim(), ms };
}

async function soniox(route, init = {}) {
  const response = await fetch(`${SONIOX_API}${route}`, {
    ...init,
    headers: { Authorization: `Bearer ${sonioxKey}`, ...init.headers },
  });
  if (!response.ok) throw new Error(`[${response.status}] ${(await response.text()).slice(0, 120)}`);
  return response.status === 204 ? null : response.json();
}

// Soniox's async API: upload the clip, start a transcription, poll until it's done,
// fetch the text. The time covers all of that, so it is not comparable with the
// real-time WebSocket (stt-rt-v6), which is what the tablet would stream to.
async function transcribeSoniox(file, config) {
  const form = new FormData();
  form.append("file", new Blob([readFileSync(path.join(clipsDir, file))]), file);
  const request = { ...config.definition };
  if (config.phrases) request.context = { terms: players.map((p) => p.name) };
  const started = performance.now();
  let fileId;
  let transcriptionId;
  try {
    fileId = (await soniox("/files", { method: "POST", body: form })).id;
    transcriptionId = (await soniox("/transcriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...request, file_id: fileId }),
    })).id;
    for (;;) {
      const { status, error_message: error } = await soniox(`/transcriptions/${transcriptionId}`);
      if (status === "completed") break;
      if (status === "error") throw new Error(`[error] ${error}`);
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    const { text } = await soniox(`/transcriptions/${transcriptionId}/transcript`);
    return { transcript: text.trim(), ms: Math.round(performance.now() - started) };
  } catch (error) {
    return { transcript: error.message, ms: Math.round(performance.now() - started) };
  } finally {
    // Soniox would otherwise keep the clip and its transcript for 30 days.
    if (transcriptionId) await soniox(`/transcriptions/${transcriptionId}`, { method: "DELETE" }).catch(() => {});
    if (fileId) await soniox(`/files/${fileId}`, { method: "DELETE" }).catch(() => {});
  }
}

const TRANSCRIBE = { azure: transcribeAzure, soniox: transcribeSoniox };

// A side the app asks about ("which Morten?"): the tablet user would tap the one they said, so take
// the choice named in the expected result. Marked "asked" so it shows in the output.
const pick = (ids, file) => ids.find((id) => expected[file].includes(nameOf.get(id))) ?? ids[0];
const named = (p, file) => ({
  winner: nameOf.get(p.choices?.winner ? pick(p.choices.winner, file) : p.winnerId),
  loser: nameOf.get(p.choices?.loser ? pick(p.choices.loser, file) : p.loserId),
});

async function interpret(transcript, file) {
  if (!transcript) return null;
  const response = await fetch(`${app}/backend/voice/interpret`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { "X-Ponghub-Token": token } : {}) },
    body: JSON.stringify({ transcript }),
  });
  if (!response.ok) return null;
  const { proposals } = await response.json();
  if (!proposals.length) return null;
  return proposals
    .map((p) => {
      const { winner, loser } = named(p, file);
      return `${winner} ${p.winnerScore}-${p.loserScore} ${loser} (${p.source}${p.choices ? ", asked" : ""})`;
    })
    .join("; ");
}

// A batch clip's expected.json entry lists its matches in order: "Aksel 11-4 Marius; Marius 11-5 Aksel".
const normalize = (result) => (result ?? "").replace(/ \((rules|llm)(, asked)?\)/g, "").toLowerCase();
const REFUSE = "(no match)";
const want = (file) => (expected[file] === REFUSE ? "" : expected[file].toLowerCase());
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

const summary = [];
/** file → set-up name → what it heard and read. */
const results = {};
for (const config of configs) {
  console.log(`\n## ${config.name}\n`);
  let right = 0;
  const times = [];
  for (const file of clips) {
    const { transcript, ms } = await TRANSCRIBE[config.provider](file, config);
    const result = await interpret(transcript, file);
    const ok = normalize(result) === want(file);
    results[file] = { ...results[file], [config.name]: { transcript, read: result, ok, ms } };
    if (ok) right += 1;
    times.push(ms);
    console.log(`${ok ? "ok  " : "MISS"} ${file} (${ms} ms)\n     heard: ${transcript || "(nothing)"}\n     read:  ${result ?? "(no match)"}${ok ? "" : `\n     said:  ${expected[file]}`}`);
  }
  summary.push({ config: config.name, right: `${right}/${clips.length}`, "median ms": median(times) });
}
writeFileSync(path.join(clipsDir, "eval-results.json"), `${JSON.stringify({ at: new Date().toISOString(), results }, null, 2)}\n`);
console.log("\n## Summary\n");
console.table(summary);
