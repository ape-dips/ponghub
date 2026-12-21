// Seeds local Redis: `pnpm redis:seed [-- --dataset <office|stress|empty>] [--if-empty]`.
// Datasets live in seed-data.mjs. Overwrites players, matches and seasons
// under the worktree's key prefix (PONGHUB_KEY_PREFIX, else the derived one, see
// worktree-env.mjs: none in the main checkout, "wt-<folder>:" in a linked worktree),
// and replaces the previous seed's accounts and leagues (seed-accounts.mjs,
// seed-writer.mjs); accounts you made yourself stay. The accounts' emails and
// passwords go into the worktree's Postgres (DATABASE_URL, else the worktree's
// database, see worktree-env.mjs) through Better Auth (seed-auth-users.mjs); it
// needs Better Auth's tables (pnpm db:migrate, which pnpm dev runs first).
import { createClient } from "redis";
import { SEED_PASSWORD, buildAccounts } from "./seed-accounts.mjs";
import { seedAuthUsersAt } from "./seed-auth-users.mjs";
import { buildDataset } from "./seed-data.mjs";
import { writeAccounts } from "./seed-writer.mjs";
import { currentWorktreeEnv, seedTarget } from "./worktree-env.mjs";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
// This worktree's prefix and database (none and "ponghub" in the main checkout, #336);
// PONGHUB_KEY_PREFIX and DATABASE_URL override them.
const { keyPrefix: KEY_PREFIX, databaseUrl: DATABASE_URL } = seedTarget(process.env, currentWorktreeEnv());
// --if-empty: leave existing data alone (used by scripts/dev.mjs on startup).
const IF_EMPTY = process.argv.includes("--if-empty");
const datasetFlag = process.argv.find((arg) => arg.startsWith("--dataset"));
const DATASET = datasetFlag?.includes("=")
  ? datasetFlag.split("=")[1]
  : datasetFlag
    ? process.argv[process.argv.indexOf(datasetFlag) + 1]
    : "office";

/** Writes the accounts into Postgres; without Postgres the rest of the seed still runs. */
const seedAuthUsers = async (accounts) => {
  try {
    await seedAuthUsersAt(DATABASE_URL, accounts);
    return true;
  } catch (error) {
    const database = new URL(DATABASE_URL).pathname.slice(1);
    console.warn(
      `Accounts skipped: could not write them into Postgres database "${database}" (${error?.message || error?.code || error}). ` +
        "Is Postgres running (pnpm redis:up) with Better Auth's tables (pnpm db:migrate)?",
    );
    return false;
  }
};

const seed = async () => {
  const { players, matches, seasons } = buildDataset(DATASET);
  const accounts = buildAccounts(DATASET);
  const client = createClient({ url: REDIS_URL });

  try {
    await client.connect();

    if (IF_EMPTY && (await client.exists(`${KEY_PREFIX}players`))) {
      return;
    }

    await client.set(`${KEY_PREFIX}players`, JSON.stringify(players));
    await client.set(`${KEY_PREFIX}matches`, JSON.stringify(matches));
    await client.set(`${KEY_PREFIX}seasons`, JSON.stringify(seasons));

    const kv = {
      get: async (key) => {
        const raw = await client.get(key);
        return raw === null ? null : JSON.parse(raw);
      },
      set: (key, value) => client.set(key, JSON.stringify(value)),
      del: (key) => client.del(key),
    };
    const signIn = (await seedAuthUsers(accounts)) ? ` (password: ${SEED_PASSWORD})` : " (no sign-in: Postgres skipped)";
    await writeAccounts(kv, KEY_PREFIX, accounts);

    console.info(
      `Seeded ${DATASET}: ${players.length} players and ${matches.length} matches into ${REDIS_URL} (prefix: "${KEY_PREFIX}", Postgres database "${new URL(DATABASE_URL).pathname.slice(1)}"), ` +
        `${accounts.users.length} accounts${signIn} and ${accounts.leagues.length + 1} leagues.`,
    );
  } finally {
    await client.disconnect();
  }
};

seed().catch((error) => {
  console.error("Failed to seed local Redis:", error);
  process.exitCode = 1;
});
