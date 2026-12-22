// Keeps local builds and test runs from taking over the laptop (#368). The
// owner works on the same machine the agents test on: three agents' builds,
// e2e runs and installs at once left the CPU at 99% and the laptop unusable.
//
// - lowerPriority(): the heavy scripts (builds, test servers, Playwright runs,
//   verify) and agent-worktree.sh set their process to below normal at start.
//   Children inherit it (Windows: BELOW_NORMAL_PRIORITY_CLASS, elsewhere nice
//   10), so builds, servers and browsers yield to the owner's apps instead of
//   competing with them. PONGHUB_PRIORITY=normal turns it off.
// - localWorkers(): Playwright workers for e2e, the accounts e2e, the layout
//   checks and design shots when not in CI, PONGHUB_LOCAL_WORKERS (default 2).
// - vitestWorkers(): Vitest's worker threads when not in CI,
//   PONGHUB_VITEST_WORKERS (default 6). Uncapped it starts one per core: on the
//   owner's 20-thread laptop the suite peaked at 8.8 GB and timed out under
//   load, and every agent's Stop hook runs it (#407). 6 workers: 3.2 GB.
// - vitestPool(): worker threads locally, forks with --no-wasm-code-gc in CI
//   (a Node 24 V8 crash, see the function).
//
// No import.meta here, so the Playwright configs (loaded as CommonJS) can import it.
import os from "node:os";

/**
 * Sets process `pid` (0: this one) to below-normal priority, unless in CI or
 * PONGHUB_PRIORITY=normal. Returns whether it did. Never throws: a run with
 * normal priority beats no run.
 * @param {number} [pid]
 * @param {Record<string, string | undefined>} [env]
 * @param {(pid: number, priority: number) => void} [setPriority]
 */
export function lowerPriority(pid = 0, env = process.env, setPriority = os.setPriority) {
  if (env.CI || env.PONGHUB_PRIORITY === "normal") return false;
  try {
    setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    return true;
  } catch {
    return false;
  }
}

/**
 * Playwright workers for a local run: PONGHUB_LOCAL_WORKERS, default 2.
 * Undefined in CI, so the config's own CI value applies.
 * @param {Record<string, string | undefined>} [env]
 */
export function localWorkers(env = process.env) {
  return workers(env, "PONGHUB_LOCAL_WORKERS", 2);
}

/**
 * How Vitest runs its workers. Locally worker threads, which are much faster.
 * In CI child processes with `--no-wasm-code-gc`: Node 24's V8 sometimes
 * frees a WebAssembly import wrapper twice when PGlite (the integration tests'
 * Postgres) is closed, and aborts with "Check failed: jit_page.has_value()"
 * (exit 133) after the tests passed. Fixed in V8 (9b8ca54d5a), not yet in a
 * Node 24 release: https://github.com/nodejs/node/issues/66366,
 * https://github.com/nodejs/node/issues/67556. V8 flags are per process, so
 * the flag needs forks. Remove this when Node 24 ships the backport.
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ pool: "threads" | "forks", execArgv: string[] }}
 */
export function vitestPool(env = process.env) {
  return env.CI ? { pool: "forks", execArgv: ["--no-wasm-code-gc"] } : { pool: "threads", execArgv: [] };
}

/**
 * Vitest workers for a local run: PONGHUB_VITEST_WORKERS, default 6.
 * Undefined in CI, so Vitest's own default applies.
 * @param {Record<string, string | undefined>} [env]
 */
export function vitestWorkers(env = process.env) {
  return workers(env, "PONGHUB_VITEST_WORKERS", 6);
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} name
 * @param {number} fallback
 */
function workers(env, name, fallback) {
  if (env.CI) return undefined;
  const wanted = Number(env[name]);
  return Number.isInteger(wanted) && wanted > 0 ? wanted : fallback;
}
