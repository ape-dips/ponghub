#!/usr/bin/env node
// Listen to the clips a `pnpm voice:eval` run got wrong and sort them, so the
// test set stays honest: fix the result when the reader said something else,
// mark it "should refuse" when the app is right to refuse it, keep it when it's
// a real miss, delete it only when the recording itself is broken.
//
//   node scripts/voice-review.mjs [--clips voice-clips/collect-1] [--all] [--port 4400]
//
// Reads <clips>/expected.json and eval-results.json (written by voice:eval), and
// readers.json if there is one ({ "01": "male, Tromsø, headset mic" }). Decisions go to
// expected.json and review.json; a delete also removes the WAV and its collect.jsonl line.
// --all lists every clip, not only the misses. Run voice:eval again afterwards to rescore.

import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";

const option = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const dir = option("clips", "voice-clips/collect-1");
const all = process.argv.includes("--all");
const port = Number(option("port", 4400));
const REFUSE = "(no match)";

const at = (name) => path.join(dir, name);
const readJson = (name, fallback) => (existsSync(at(name)) ? JSON.parse(readFileSync(at(name), "utf8")) : fallback);
// Read just before each write: the dev server may be adding clips from the collection page at the same time.
const updateJson = (name, change) => writeFileSync(at(name), `${JSON.stringify(change(readJson(name, {})), null, 2)}\n`);

if (!existsSync(at("eval-results.json"))) {
  console.error(`No ${dir}/eval-results.json: run pnpm voice:eval -- --clips ${dir} first.`);
  process.exit(1);
}

const normalize = (result) => (result ?? "").replace(/ \((rules|llm)(, asked)?\)/g, "").toLowerCase();
const isRight = (read, expected) => normalize(read) === (expected === REFUSE ? "" : expected.toLowerCase());
const escape = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** "Aksel 11-4 Marius; Marius 12-10 Aksel": the form expected.json uses. */
const RESULT = /^[^;]+ \d{1,2}-\d{1,2} [^;]+(; [^;]+ \d{1,2}-\d{1,2} [^;]+)*$/;

function clips() {
  const expected = readJson("expected.json", {});
  const { at: evaluated, results } = readJson("eval-results.json", { results: {} });
  const review = readJson("review.json", {});
  const list = Object.keys(results)
    .filter((file) => expected[file] && existsSync(at(file)))
    .sort()
    .map((file) => {
      const configs = Object.entries(results[file]).map(([name, r]) => ({ name, ...r, ok: isRight(r.read, expected[file]) }));
      return { file, expected: expected[file], configs, review: review[file] };
    });
  return { evaluated, list: all ? list : list.filter((clip) => clip.review || clip.configs.some((c) => !c.ok)) };
}

const DECISIONS = { keep: "Kept as a real miss", fix: "Result fixed", refuse: "Should refuse" };

function card(clip, readers) {
  const reader = clip.file.slice(0, 2);
  const configs = clip.configs
    .map(
      (c) => `<tr class="${c.ok ? "ok" : "miss"}"><th>${escape(c.name)}</th><td>${c.ok ? "right" : "wrong"}</td>
        <td><div>heard: ${escape(c.transcript || "(nothing)")}</div><div>read: ${escape(c.read ?? REFUSE)}</div></td></tr>`,
    )
    .join("");
  const decided = clip.review ? `<p class="decided">${DECISIONS[clip.review.action]}</p>` : "";
  return `<section class="${clip.review ? "reviewed" : ""}" data-file="${escape(clip.file)}">
    <h2>Reader ${escape(reader)} <small>${escape(readers[reader] ?? "")}</small></h2>
    <p class="file">${escape(clip.file)}</p>
    <audio controls preload="none" src="/clip?file=${encodeURIComponent(clip.file)}"></audio>
    <p>Should be: <strong>${escape(clip.expected)}</strong></p>
    <table>${configs}</table>
    ${decided}
    <div class="actions">
      <button data-action="keep">Keep</button>
      <button data-action="refuse">Should refuse</button>
      <input value="${escape(clip.expected === REFUSE ? "" : clip.expected)}" aria-label="What was actually said">
      <button data-action="fix">Fix result</button>
      <button data-action="delete" class="danger">Delete</button>
    </div>
  </section>`;
}

function page() {
  const { evaluated, list } = clips();
  const readers = readJson("readers.json", {});
  const left = list.filter((clip) => !clip.review).length;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Voice clip review</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 60rem; margin: 2rem auto; padding: 0 1rem; background: #111; color: #eee; }
  section { border: 1px solid #444; border-radius: .5rem; padding: 1rem; margin: 1rem 0; }
  section.reviewed { opacity: .5; }
  h2 { margin: 0; font-size: 1.1rem; } small { color: #aaa; font-weight: normal; }
  .file { color: #888; font-size: .8rem; margin: 0 0 .5rem; word-break: break-all; }
  audio { width: 100%; } table { width: 100%; border-collapse: collapse; font-size: .9rem; }
  th, td { text-align: left; vertical-align: top; padding: .25rem .5rem; border-top: 1px solid #333; }
  th { width: 14rem; font-weight: normal; } tr.ok td:nth-child(2) { color: #6c6; } tr.miss td:nth-child(2) { color: #e66; }
  .actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .75rem; }
  .actions input { flex: 1; min-width: 16rem; padding: .4rem; background: #222; color: #eee; border: 1px solid #555; border-radius: .25rem; }
  button { padding: .4rem .8rem; background: #333; color: #eee; border: 1px solid #555; border-radius: .25rem; cursor: pointer; }
  button.danger { border-color: #a44; } .decided { color: #6c6; margin: .5rem 0 0; }
</style>
<h1>Voice clip review</h1>
<p>${list.length} ${list.length === 1 ? "clip" : "clips"}${all ? "" : " that a set-up got wrong"}, ${left} not reviewed yet. Eval run: ${escape(evaluated)}.
Fix the result if the reader said something else, Should refuse if the app was right not to read it,
Keep if it's a real miss, Delete only a broken recording. Rerun voice:eval to rescore.</p>
${list.map((clip) => card(clip, readers)).join("\n")}
<script>
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const section = button.closest("section");
    const action = button.dataset.action;
    if (action === "delete" && !confirm("Delete this recording for good?")) return;
    const response = await fetch("/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file: section.dataset.file, action, expected: section.querySelector("input").value.trim() }),
    });
    if (!response.ok) return alert(await response.text());
    location.reload();
  });
</script></html>`;
}

function decide({ file, action, expected }) {
  const current = readJson("expected.json", {});
  if (typeof file !== "string" || !current[file] || file !== path.basename(file)) return "Unknown clip";
  const was = current[file];
  if (action === "delete") {
    unlinkSync(at(file));
    const without = (entries) => Object.fromEntries(Object.entries(entries).filter(([name]) => name !== file));
    updateJson("expected.json", without);
    updateJson("review.json", without);
    if (existsSync(at("collect.jsonl"))) {
      const lines = readFileSync(at("collect.jsonl"), "utf8").split("\n").filter((line) => line && JSON.parse(line).file !== file);
      writeFileSync(at("collect.jsonl"), lines.length ? `${lines.join("\n")}\n` : "");
    }
    return null;
  }
  if (action === "fix" && !RESULT.test(expected ?? "")) return 'Write it as "Aksel 11-4 Marius", several separated by "; "';
  if (!DECISIONS[action]) return "Unknown action";
  const next = { keep: was, refuse: REFUSE, fix: expected }[action];
  updateJson("expected.json", (all) => ({ ...all, [file]: next }));
  updateJson("review.json", (all) => ({ ...all, [file]: { action, was, at: new Date().toISOString() } }));
  return null;
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://localhost");
  if (request.method === "GET" && url.pathname === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page());
  } else if (request.method === "GET" && url.pathname === "/clip") {
    const file = url.searchParams.get("file") ?? "";
    if (file !== path.basename(file) || !readJson("expected.json", {})[file] || !existsSync(at(file))) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "audio/wav" }).end(readFileSync(at(file)));
  } else if (request.method === "POST" && url.pathname === "/review") {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      try {
        const problem = decide(JSON.parse(body));
        response.writeHead(problem ? 400 : 204, { "Content-Type": "text/plain; charset=utf-8" }).end(problem ?? "");
      } catch (error) {
        response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end(String(error));
      }
    });
  } else {
    response.writeHead(404).end();
  }
});

server.listen(port, "127.0.0.1", () => {
  const address = `http://localhost:${port}`;
  console.log(`Reviewing ${dir} at ${address} (Ctrl+C to stop)`);
  if (process.platform === "win32") spawn("cmd", ["/c", "start", "", address], { stdio: "ignore", detached: true }).unref();
});
