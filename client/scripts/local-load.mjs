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
  if (env.CI) return undefined;
  const wanted = Number(env.PONGHUB_LOCAL_WORKERS);
  return Number.isInteger(wanted) && wanted > 0 ? wanted : 2;
}
