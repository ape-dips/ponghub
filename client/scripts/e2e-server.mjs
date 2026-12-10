// The server Playwright starts locally: a production build of the current code,
// like CI. prod-build.mjs reuses the last build when its inputs are unchanged.
// `next dev` reloads pages while it compiles routes on first visit, which aborts
// navigations at random, so e2e doesn't run against it (PLAYWRIGHT_DEV=1 does,
// for quick iteration).
//
// Uses this worktree's e2e port (dev port + 1000) and Redis namespace, so it runs
// alongside this worktree's `pnpm dev` and other worktrees. See worktree-env.mjs.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { ensureBuild } from "./prod-build.mjs";
import { LOCAL_AUTH_SECRET, LOCAL_SHARED_SECRET, currentWorktreeEnv } from "./worktree-env.mjs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const { e2ePort, keyPrefix } = currentWorktreeEnv();
const env = {
  ...process.env,
  PONGHUB_KEY_PREFIX: keyPrefix,
  PONGHUB_SHARED_SECRET: process.env.PONGHUB_SHARED_SECRET?.trim() || LOCAL_SHARED_SECRET,
  PONGHUB_AUTH_SECRET: process.env.PONGHUB_AUTH_SECRET?.trim() || LOCAL_AUTH_SECRET,
  // What's New shows this fixed list instead of the git history (lib/server/changelog.ts).
  PONGHUB_CHANGELOG_FILE: "tests/fixtures/changelog.json",
  NEXT_TELEMETRY_DISABLED: "1",
};

const run = (command) => {
  const result = spawnSync(command, { env, stdio: "inherit", shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (env.KV_USE_LOCAL_REDIS === "1") run("node scripts/seed-local-redis.mjs --if-empty");
await ensureBuild(env);
run(`next start --port ${e2ePort}`);
