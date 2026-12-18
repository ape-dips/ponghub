// The worktree's database in Postgres (#351): create it, drop it, and create
// Better Auth's tables in it with its own CLI (`auth migrate`, which reads
// lib/server/accounts/betterAuth.ts). Used by `pnpm db:migrate`, `pnpm dev`,
// the e2e servers, `agent-worktree.sh remove` and, for `migrate` alone, the
// Vercel build (vercel-db-migrate.mjs).
//
//   node scripts/local-db.mjs drop <url>...   # drop databases, e.g. a removed worktree's
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { LOCAL_BETTER_AUTH_SECRET } from "./worktree-env.mjs";

const nameOf = (url) => decodeURIComponent(new URL(url).pathname.slice(1));
const quoted = (name) => `"${name.replaceAll('"', '""')}"`;

// Same server and credentials, the maintenance database every Postgres has.
const maintenance = (url) => {
  const admin = new URL(url);
  admin.pathname = "/postgres";
  return admin.toString();
};

const withClient = async (url, work) => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
};

/** Drops the database in `url` if it exists, even with open connections. */
export const dropDatabase = (url) =>
  withClient(maintenance(url), (c) => c.query(`drop database if exists ${quoted(nameOf(url))} with (force)`));

/** Creates the database in `url` unless it exists. `fresh` drops it first. Returns whether it was created. */
export async function ensureDatabase(url, { fresh = false } = {}) {
  if (fresh) await dropDatabase(url);
  try {
    await withClient(url, () => undefined);
    return false;
  } catch (error) {
    if (error?.code !== "3D000") throw error; // 3D000: the database doesn't exist
  }
  await withClient(maintenance(url), (c) => c.query(`create database ${quoted(nameOf(url))}`));
  return true;
}

/** Creates or updates Better Auth's tables in the database in `url`. Returns whether it worked. */
export function migrate(url, env = process.env) {
  const result = spawnSync("auth migrate --config lib/server/accounts/betterAuth.ts --yes", {
    env: { ...env, DATABASE_URL: url, BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET?.trim() || LOCAL_BETTER_AUTH_SECRET },
    stdio: "inherit",
    shell: true,
  });
  return result.status === 0;
}

/** ensureDatabase, then migrate. False (with the reason printed) when Postgres can't be reached. */
export async function prepareDatabase(url, options = {}) {
  try {
    if (await ensureDatabase(url, options)) console.info(`Created database ${nameOf(url)}`);
  } catch (error) {
    console.warn(`Postgres at ${new URL(url).host}: ${error?.message || error?.code || error}`);
    return false;
  }
  return migrate(url, options.env);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, ...urls] = process.argv.slice(2);
  if (command !== "drop" || urls.length === 0) {
    console.error("Usage: node scripts/local-db.mjs drop <url>...");
    process.exit(1);
  }
  for (const url of urls) {
    await dropDatabase(url);
    console.log(`Dropped database ${nameOf(url)}`);
  }
}
