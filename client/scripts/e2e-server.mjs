// The server Playwright starts locally: a production build of the current code,
// like CI. prod-build.mjs reuses the last build when its inputs are unchanged.
// `next dev` reloads pages while it compiles routes on first visit, which aborts
// navigations at random, so e2e doesn't run against it (PLAYWRIGHT_DEV=1 does,
// for quick iteration).
//
// Uses this worktree's e2e port (dev port + 1000) and Redis namespace, so it runs
// alongside this worktree's `pnpm dev` and other worktrees. See worktree-env.mjs.
//
// `--accounts`: the build with the `accounts` toggle on (.next-accounts), on the
// accounts port (dev port + 4000) with its own Redis namespace (`<prefix>accounts:`),
// for playwright.accounts.config.ts. It runs next to the toggle-off e2e server.
// That namespace is cleared on every start, so each run begins like CI's fresh
// Redis: its sign-ups would otherwise count against the next run's limit of 10
// per IP per hour (#294).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { clearLocalPrefix } from "./clear-redis-prefix.mjs";
import { lowerPriority } from "./local-load.mjs";
import { accountsBuildEnv, ensureBuild } from "./prod-build.mjs";
import { LOCAL_AUTH_SECRET, LOCAL_SHARED_SECRET, currentWorktreeEnv } from "./worktree-env.mjs";

// Below normal, so the server yields to the owner's apps (local-load.mjs).
lowerPriority();
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const accounts = process.argv.includes("--accounts");
const { e2ePort, accountsPort, keyPrefix } = currentWorktreeEnv();
const base = {
  ...process.env,
  PONGHUB_KEY_PREFIX: accounts ? `${keyPrefix}accounts:` : keyPrefix,
  PONGHUB_SHARED_SECRET: process.env.PONGHUB_SHARED_SECRET?.trim() || LOCAL_SHARED_SECRET,
  PONGHUB_AUTH_SECRET: process.env.PONGHUB_AUTH_SECRET?.trim() || LOCAL_AUTH_SECRET,
  // What's New shows this fixed list instead of the git history (lib/server/changelog.ts).
  PONGHUB_CHANGELOG_FILE: "tests/fixtures/changelog.json",
  NEXT_TELEMETRY_DISABLED: "1",
};
const env = accounts ? accountsBuildEnv(base) : base;

const run = (command) => {
  const result = spawnSync(command, { env, stdio: "inherit", shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (env.KV_USE_LOCAL_REDIS === "1") {
  if (accounts) {
    const cleared = await clearLocalPrefix(env.REDIS_URL || "redis://localhost:6379", env.PONGHUB_KEY_PREFIX);
    console.info(`Cleared ${cleared} keys under "${env.PONGHUB_KEY_PREFIX}" for a fresh accounts run.`);
  }
  run("node scripts/seed-local-redis.mjs --if-empty");
}
await ensureBuild(env);
run(`next start --port ${accounts ? accountsPort : e2ePort}`);
