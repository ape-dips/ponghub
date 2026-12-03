// Processes holding the production build (the design apps, which serve it on
// random ports): a rebuild in this worktree waits until they're gone. No
// import.meta here, so Playwright's CommonJS transform can load it.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const holdersDir = (clientDir) => path.join(clientDir, "node_modules", ".cache", "ponghub-build-holders");

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

/**
 * Pids of other live holders; entries of exited processes are removed. A build
 * started by a holder (PONGHUB_BUILD_PARENT=<its pid>) doesn't wait for it.
 */
export function otherHolders(dir) {
  if (!existsSync(dir)) return [];
  const self = new Set([process.pid, Number(process.env.PONGHUB_BUILD_PARENT)]);
  return readdirSync(dir)
    .map(Number)
    .filter((pid) => {
      if (self.has(pid)) return false;
      if (alive(pid)) return true;
      rmSync(path.join(dir, String(pid)), { force: true });
      return false;
    });
}

/** Marks the build as in use by this process until release() or exit. */
export function holdBuild(dir) {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, String(process.pid));
  writeFileSync(file, "");
  return () => rmSync(file, { force: true });
}
