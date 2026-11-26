// `pnpm dev`: next dev on this worktree's port and Redis namespace, so parallel
// worktrees never share a server or data. See worktree-env.mjs.
// An explicit `--port N` (or PORT) still wins.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { currentWorktreeEnv } from "./worktree-env.mjs";

// Next loads .env.local itself; read it here too to know whether Redis is local.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const args = process.argv.slice(2).filter((a) => a !== "--");
const portFlag = args.indexOf("--port");
const env = currentWorktreeEnv(
  portFlag >= 0 ? { ...process.env, PORT: args[portFlag + 1] } : process.env,
);
if (portFlag < 0) args.push("--port", String(env.port));

const childEnv = { ...process.env, PONGHUB_KEY_PREFIX: env.keyPrefix };
console.info(`ponghub dev: http://127.0.0.1:${env.port}  redis prefix "${env.keyPrefix}"`);

// A fresh worktree namespace starts with the sample data. Skipped (with a
// warning) when Redis isn't running; the app shows the error itself then.
if (process.env.KV_USE_LOCAL_REDIS === "1") {
  const seed = spawnSync(process.execPath, ["scripts/seed-local-redis.mjs", "--if-empty"], {
    env: childEnv,
    stdio: "inherit",
  });
  if (seed.status !== 0) console.warn("Seeding skipped: is Redis running? (pnpm redis:up)");
}

const child = spawn("next", ["dev", ...args], { env: childEnv, stdio: "inherit", shell: true });
child.on("exit", (code) => process.exit(code ?? 0));
