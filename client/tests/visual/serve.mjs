// Production server for the visual suite: frozen clock, UTC, its own port and
// Redis prefix, reseeded with fixed data on every start. Started by
// playwright.visual.config.ts. Shares the production build with e2e (scripts/prod-build.mjs).
import { spawnSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { lowerPriority } from "../../scripts/local-load.mjs";
import { ensureBuild } from "../../scripts/prod-build.mjs";
import { LOCAL_SHARED_SECRET } from "../../scripts/worktree-env.mjs";
import { VISUAL_KEY_PREFIX, VISUAL_PORT } from "./constants.mjs";

// Below normal, so the server yields to the owner's apps (scripts/local-load.mjs).
lowerPriority();
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const preload = "--import=./tests/visual/freeze-time.mjs";
const env = {
  PONGHUB_SHARED_SECRET: LOCAL_SHARED_SECRET,
  ...process.env,
  TZ: "UTC",
  PONGHUB_KEY_PREFIX: VISUAL_KEY_PREFIX,
  // What's New shows this fixed list instead of the git history (lib/server/changelog.ts).
  PONGHUB_CHANGELOG_FILE: "tests/fixtures/changelog.json",
  NEXT_TELEMETRY_DISABLED: "1",
};
const run = (args, extraEnv = {}) => {
  const result = spawnSync(args.join(" "), { env: { ...env, ...extraEnv }, stdio: "inherit", shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

// Full reseed (no --if-empty): same players, matches and seasons every run.
run(["node", preload, "scripts/seed-local-redis.mjs"]);
await ensureBuild(env);

const child = spawn(["pnpm", "exec", "next", "start", "--port", String(VISUAL_PORT)].join(" "), {
  env: { ...env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} ${preload}`.trim() },
  stdio: "inherit",
  shell: true,
});
child.on("exit", (code) => process.exit(code ?? 0));
