// Every local Playwright run goes through here (#368): `pnpm test:e2e`,
// `test:e2e:accounts` and `test:visual` (via playwright-with-build.mjs),
// `test:layout`, `theme:preview`, `design:shots` and verify's browser steps.
//
//   node scripts/run-playwright.mjs test -c playwright.layout.config.ts
//   import { runPlaywright } from "./run-playwright.mjs"
//
// - Below-normal priority for the runner, its servers and browsers (local-load.mjs).
// - One run at a time across the machine: it takes one of PONGHUB_BROWSER_SLOTS
//   (default 1) slots and says so while it waits. A run inside one that already
//   holds a slot (verify's steps) doesn't wait for itself. CI never queues, and
//   neither does `--ui`, which can stay open for hours.
// - `pnpm test:e2e -- <spec>`: pnpm passes the `--` on, and Playwright then
//   ignores the file filter and runs everything. The first `--` is dropped.
// - No orphaned browsers: when the run is interrupted, or this process exits
//   while Playwright still runs, the whole tree is ended (Windows: taskkill /T
//   /F, elsewhere Playwright's process group). Killing only the runner left 44
//   chrome-headless-shell processes behind on Windows.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keepAwake } from "./keep-awake.mjs";
import { lowerPriority } from "./local-load.mjs";
import { withSlot } from "./prod-build.mjs";

const BROWSER_SLOTS_DIR = path.join(tmpdir(), "ponghub-browser-slots");

/**
 * Playwright's arguments without the `--` pnpm passes through.
 * @param {string[]} args
 */
export function playwrightArgs(args) {
  const i = args.indexOf("--");
  return i === -1 ? [...args] : [...args.slice(0, i), ...args.slice(i + 1)];
}

/**
 * Runs fn in one of the machine-wide browser slots, waiting for a free one.
 * Marks env (default process.env) with PONGHUB_BROWSER_SLOT=held while it
 * holds it, so nested runs and child processes don't queue behind themselves.
 * @template T
 * @param {() => Promise<T>} fn
 * @param {{ root?: string, env?: Record<string, string | undefined>, slots?: number, pollMs?: number, onWait?: () => void }} [options]
 * @returns {Promise<T>}
 */
export async function withBrowserSlot(fn, options = {}) {
  const { root = BROWSER_SLOTS_DIR, env = process.env, pollMs } = options;
  const slots = options.slots ?? (Number(env.PONGHUB_BROWSER_SLOTS) || 1);
  if (env.CI || env.PONGHUB_BROWSER_SLOT === "held") return fn();
  const onWait =
    options.onWait ??
    (() => console.log(`[playwright] Another Playwright run on this machine is using the browsers; waiting for it (PONGHUB_BROWSER_SLOTS=${slots}).`));
  return withSlot(
    root,
    slots,
    async () => {
      env.PONGHUB_BROWSER_SLOT = "held";
      try {
        return await fn();
      } finally {
        delete env.PONGHUB_BROWSER_SLOT;
      }
    },
    { pollMs, onWait },
  );
}

/**
 * Ends a child process and everything it started. On Unix the child must have
 * been spawned with `detached: true` (its own process group).
 * @param {import("node:child_process").ChildProcess} child
 */
export function endTree(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore", windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];

/**
 * Runs the Playwright CLI with `args` (see the top of the file). Resolves with its exit code.
 * @param {string[]} args
 * @param {{ env?: Record<string, string | undefined>, cwd?: string }} [options]
 * @returns {Promise<number>}
 */
export async function runPlaywright(args, { env = process.env, cwd } = {}) {
  lowerPriority();
  keepAwake();
  const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
  const run = () =>
    new Promise((resolve) => {
      const held = process.env.PONGHUB_BROWSER_SLOT ? { PONGHUB_BROWSER_SLOT: process.env.PONGHUB_BROWSER_SLOT } : {};
      const child = spawn(process.execPath, [cli, ...args], {
        env: { ...env, ...held },
        cwd,
        stdio: "inherit",
        detached: process.platform !== "win32",
      });
      const stop = () => endTree(child);
      const interrupted = () => {
        stop();
        process.exit(130);
      };
      process.on("exit", stop);
      for (const signal of SIGNALS) process.on(signal, interrupted);
      child.on("exit", (code, signal) => {
        process.off("exit", stop);
        for (const s of SIGNALS) process.off(s, interrupted);
        resolve(code ?? (signal ? 1 : 0));
      });
    });
  return args.includes("--ui") ? run() : withBrowserSlot(run);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(await runPlaywright(playwrightArgs(process.argv.slice(2))));
}
