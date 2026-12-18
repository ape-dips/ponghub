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
// per IP per hour (#294). Its Postgres database (`<worktree database>_accounts`)
// is recreated on every start for the same reason. Its unsent emails go to
// E2E_MAIL_OUTBOX, where the tests find the verification links (#355). Its
// leaked-password checks go to a fake Have I Been Pwned (fake-pwned-passwords.mjs, #358).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { clearLocalPrefix } from "./clear-redis-prefix.mjs";
import { lowerPriority } from "./local-load.mjs";
import { accountsBuildEnv, ensureBuild } from "./prod-build.mjs";
import { prepareDatabase } from "./local-db.mjs";
import {
  E2E_MAIL_OUTBOX,
  LOCAL_AUTH_SECRET,
  LOCAL_BETTER_AUTH_SECRET,
  LOCAL_SHARED_SECRET,
  currentWorktreeEnv,
  databaseWithSuffix,
} from "./worktree-env.mjs";

// Below normal, so the server yields to the owner's apps (local-load.mjs).
lowerPriority();
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const accounts = process.argv.includes("--accounts");
const { e2ePort, accountsPort, keyPrefix, databaseUrl } = currentWorktreeEnv();
const port = accounts ? accountsPort : e2ePort;
const base = {
  ...process.env,
  PONGHUB_KEY_PREFIX: accounts ? `${keyPrefix}accounts:` : keyPrefix,
  PONGHUB_SHARED_SECRET: process.env.PONGHUB_SHARED_SECRET?.trim() || LOCAL_SHARED_SECRET,
  PONGHUB_AUTH_SECRET: process.env.PONGHUB_AUTH_SECRET?.trim() || LOCAL_AUTH_SECRET,
  DATABASE_URL: accounts ? databaseWithSuffix(databaseUrl, "_accounts") : databaseUrl,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET?.trim() || LOCAL_BETTER_AUTH_SECRET,
  // The URL the browser uses: localhost for the accounts run (playwright.accounts.config.ts).
  BETTER_AUTH_URL: `http://${accounts ? "localhost" : "127.0.0.1"}:${port}`,
  // What's New shows this fixed list instead of the git history (lib/server/changelog.ts).
  PONGHUB_CHANGELOG_FILE: "tests/fixtures/changelog.json",
  // Never real email from e2e, even with a key in .env.local. The accounts run
  // writes it to a file its tests read the links from (#355), emptied on every start.
  RESEND_API_KEY: "",
  ...(accounts ? { PONGHUB_MAIL_OUTBOX: resolve(E2E_MAIL_OUTBOX) } : {}),
  NEXT_TELEMETRY_DISABLED: "1",
};
const env = accounts ? accountsBuildEnv(base) : base;

if (accounts) {
  mkdirSync(dirname(env.PONGHUB_MAIL_OUTBOX), { recursive: true });
  rmSync(env.PONGHUB_MAIL_OUTBOX, { force: true });
}

const run = (command) => {
  const result = spawnSync(command, { env, stdio: "inherit", shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (env.KV_USE_LOCAL_REDIS === "1") {
  if (accounts) {
    const cleared = await clearLocalPrefix(env.REDIS_URL || "redis://localhost:6379", env.PONGHUB_KEY_PREFIX);
    console.info(`Cleared ${cleared} keys under "${env.PONGHUB_KEY_PREFIX}" for a fresh accounts run.`);
  }
  // The database first: the seed writes its accounts there.
  if (!(await prepareDatabase(env.DATABASE_URL, { fresh: accounts, env }))) {
    console.error("Is Postgres running? (pnpm redis:up)");
    process.exit(1);
  }
  run("node scripts/seed-local-redis.mjs --if-empty");
}
await ensureBuild(env);
if (accounts) {
  // Preloaded into the server only: the build and the seed never check passwords.
  const fake = pathToFileURL(resolve("scripts/fake-pwned-passwords.mjs")).href;
  env.NODE_OPTIONS = [process.env.NODE_OPTIONS, `--import=${fake}`].filter(Boolean).join(" ");
  env.PONGHUB_FAKE_PWNED_PASSWORDS = "1";
}
run(`next start --port ${port}`);
