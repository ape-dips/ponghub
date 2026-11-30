// The production build e2e and visual regression run against, built only when
// its inputs changed and never by two processes at once.
//
//   node scripts/prod-build.mjs            build if stale (CLI)
//   import { ensureBuild } from "./prod-build.mjs"
//
// - Reuse: a fingerprint of the build inputs (app code, config, lockfile, .env*,
//   NEXT_PUBLIC_* variables) is stored next to the build. Editing only tests,
//   scripts or docs reuses it, so re-running e2e after a test fix takes seconds.
//   Pages are dynamic and server env (Redis prefix, secrets) is read at runtime,
//   so one build serves e2e and visual alike.
// - One builder per worktree: a lock serializes builds, and a rebuild waits while
//   this worktree's e2e or visual server still serves the old build, or while a
//   process holds it (build-holders.mjs: the design apps, on random ports).
// - A few builders per machine: at most PONGHUB_BUILD_SLOTS (default 3) `next
//   build`s run at once across all worktrees; the rest queue instead of
//   starving each other into timeouts.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { holdersDir, otherHolders } from "./build-holders.mjs";
import { currentWorktreeEnv } from "./worktree-env.mjs";

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAMP = path.join(clientDir, ".next", "ponghub-build-inputs");
const LOCK = path.join(clientDir, "node_modules", ".cache", "ponghub-build.lock");
const SLOTS_DIR = path.join(tmpdir(), "ponghub-build-slots");
const HOLDERS = holdersDir(clientDir);
const ENV_FILES = [".env", ".env.local", ".env.production", ".env.production.local"];

const NOT_INPUTS = [
  /^(tests|scripts|docs|coverage|test-results|playwright-report)\//,
  /\.md$/,
  /^playwright(\.\w+)?\.config\.ts$/,
  /^vitest\.config\.ts$/,
  /^eslint\.config\.mjs$/,
  /^\.pa11yci\.cjs$/,
  /^stryker/,
];

/** Whether a client/-relative path can change what `next build` produces. */
export const isBuildInput = (file) => !NOT_INPUTS.some((pattern) => pattern.test(file));

/** Hash of the build inputs. `read` returns a file's content, or null if it was deleted. */
export function fingerprint({ files, read, env, extra }) {
  const hash = createHash("sha256");
  for (const file of [...files].sort()) hash.update(`${file}\0${read(file) ?? "<deleted>"}\0`);
  for (const key of Object.keys(env).filter((k) => k.startsWith("NEXT_PUBLIC_")).sort()) {
    hash.update(`${key}=${env[key]}\0`);
  }
  for (const item of extra) hash.update(`${item}\0`);
  return hash.digest("hex");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

/** mkdir-based lock. Returns true when taken; clears locks left by dead processes. */
function tryLock(dir) {
  try {
    mkdirSync(dir, { recursive: false });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    let owner = 0;
    try {
      owner = Number(readFileSync(path.join(dir, "owner"), "utf8"));
    } catch {
      // Just created by another process that hasn't written its pid yet.
      if (Date.now() - statSync(dir, { throwIfNoEntry: false })?.mtimeMs < 10_000) return false;
    }
    if (owner && alive(owner)) return false;
    rmSync(dir, { recursive: true, force: true });
    return tryLock(dir);
  }
  writeFileSync(path.join(dir, "owner"), String(process.pid));
  return true;
}

/** Runs fn while holding the lock at `dir`, waiting for it if needed. */
export async function withDirLock(dir, fn, { pollMs = 500, onWait } = {}) {
  mkdirSync(path.dirname(dir), { recursive: true });
  let waited = false;
  while (!tryLock(dir)) {
    if (!waited) onWait?.();
    waited = true;
    await sleep(pollMs);
  }
  try {
    return await fn();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Runs fn in one of `slots` machine-wide slots under `root`, waiting for a free one. */
export async function withSlot(root, slots, fn, { pollMs = 1000, onWait } = {}) {
  mkdirSync(root, { recursive: true });
  let waited = false;
  for (;;) {
    for (let i = 0; i < slots; i++) {
      const dir = path.join(root, `slot-${i}`);
      if (tryLock(dir)) {
        try {
          return await fn();
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
    }
    if (!waited) onWait?.();
    waited = true;
    await sleep(pollMs);
  }
}

const listening = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });

function currentFingerprint(env) {
  const git = (...args) => execFileSync("git", args, { cwd: clientDir, encoding: "utf8" });
  const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ".")
    .split("\0")
    .filter((file) => file && isBuildInput(file));
  const read = (file) => {
    try {
      return readFileSync(path.join(clientDir, file));
    } catch {
      return null;
    }
  };
  const extra = ENV_FILES.filter((f) => existsSync(path.join(clientDir, f))).map((f) => `${f}=${read(f)}`);
  return fingerprint({ files: [...new Set(files)], read, env, extra: [process.version, ...extra] });
}

const stamp = () => (existsSync(STAMP) ? readFileSync(STAMP, "utf8") : null);
const log = (message) => console.log(`[prod-build] ${message}`);

function nextBuild(env) {
  return new Promise((resolve, reject) => {
    // Next's CLI via node, so this works outside pnpm scripts too (no PATH, no shell).
    const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
    const child = spawn(process.execPath, [next, "build"], { cwd: clientDir, env, stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`next build exited with ${code}`))));
    child.on("error", reject);
  });
}

/** Makes sure .next holds a production build of the current inputs. */
export async function ensureBuild(env = process.env) {
  const wanted = currentFingerprint(env);
  if (stamp() === wanted) return log("Inputs unchanged since the last build: reusing it.");

  await withDirLock(LOCK, async () => {
    if (stamp() === wanted) return log("Another run in this worktree just built these inputs: reusing it.");

    const { e2ePort, visualPort } = currentWorktreeEnv(env);
    const inUse = async () => (await listening(e2ePort)) || (await listening(visualPort)) || otherHolders(HOLDERS).length > 0;
    for (let waited = 0; await inUse(); waited += 2) {
      const what = `this worktree's server on :${e2ePort} or :${visualPort}, or a design run (pids ${otherHolders(HOLDERS).join(", ") || "none"})`;
      if (waited === 0) log(`Waiting for ${what} to stop before rebuilding.`);
      if (waited >= 600) throw new Error(`${what} kept running for 10 min. Stop it and retry.`);
      await sleep(2000);
    }

    const slots = Number(env.PONGHUB_BUILD_SLOTS) || 3;
    await withSlot(SLOTS_DIR, slots, async () => {
      rmSync(STAMP, { force: true });
      await nextBuild({ ...env, NEXT_TELEMETRY_DISABLED: "1" });
      writeFileSync(STAMP, wanted);
    }, { onWait: () => log(`${slots} builds already running on this machine; waiting for a slot (PONGHUB_BUILD_SLOTS).`) });
  }, { onWait: () => log("Another run in this worktree is building; waiting for it.") });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ensureBuild().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
