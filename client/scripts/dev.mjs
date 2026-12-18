// `pnpm dev`: next dev on this worktree's port and Redis namespace, so parallel
// worktrees never share a server or data. See worktree-env.mjs.
// An explicit `--port N` (or PORT) still wins.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { prepareDatabase } from "./local-db.mjs";
import {
  LOCAL_AUTH_SECRET,
  LOCAL_BETTER_AUTH_SECRET,
  LOCAL_SHARED_SECRET,
  currentWorktreeEnv,
} from "./worktree-env.mjs";

// Next loads .env.local itself; read it here too to know whether Redis is local.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const args = process.argv.slice(2).filter((a) => a !== "--");
const portFlag = args.indexOf("--port");
const env = currentWorktreeEnv(
  portFlag >= 0 ? { ...process.env, PORT: args[portFlag + 1] } : process.env,
);
if (portFlag < 0) args.push("--port", String(env.port));

const childEnv = {
  ...process.env,
  PONGHUB_KEY_PREFIX: env.keyPrefix,
  PONGHUB_SHARED_SECRET: process.env.PONGHUB_SHARED_SECRET?.trim() || LOCAL_SHARED_SECRET,
  PONGHUB_AUTH_SECRET: process.env.PONGHUB_AUTH_SECRET?.trim() || LOCAL_AUTH_SECRET,
  DATABASE_URL: env.databaseUrl,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET?.trim() || LOCAL_BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL?.trim() || `http://127.0.0.1:${env.port}`,
};
const database = new URL(env.databaseUrl).pathname.slice(1);
console.info(`ponghub dev: http://127.0.0.1:${env.port}  redis prefix "${env.keyPrefix}"  database "${database}"`);

// A fresh worktree namespace starts with the sample data. Skipped (with a
// warning) when Redis isn't running; the app shows the error itself then.
if (process.env.KV_USE_LOCAL_REDIS === "1") {
  // The worktree's database and Better Auth's tables, as `pnpm db:migrate` makes
  // them, first: the seed writes its accounts there.
  if (!(await prepareDatabase(env.databaseUrl, { env: childEnv }))) {
    console.warn("Database skipped: is Postgres running? (pnpm redis:up)");
  }
  const seed = spawnSync(process.execPath, ["scripts/seed-local-redis.mjs", "--if-empty"], {
    env: childEnv,
    stdio: "inherit",
  });
  if (seed.status !== 0) console.warn("Seeding skipped: is Redis running? (pnpm redis:up)");
}

// One command string: passing args alongside shell:true is deprecated (DEP0190).
const child = spawn(["next", "dev", ...args].join(" "), { env: childEnv, stdio: "inherit", shell: true });
child.on("exit", (code) => process.exit(code ?? 0));
