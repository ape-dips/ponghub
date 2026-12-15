// Seeds local Redis: `pnpm redis:seed [-- --dataset <office|stress|empty>] [--if-empty]`.
// Datasets live in seed-data.mjs. Overwrites players, matches and seasons
// under PONGHUB_KEY_PREFIX (the per-worktree namespace, see worktree-env.mjs),
// and replaces the previous seed's accounts and leagues (seed-accounts.mjs,
// seed-writer.mjs); accounts you made yourself stay.
import { createClient } from "redis";
import { SEED_PASSWORD, buildAccounts } from "./seed-accounts.mjs";
import { buildDataset } from "./seed-data.mjs";
import { hashSeedPassword, writeAccounts } from "./seed-writer.mjs";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
const KEY_PREFIX = process.env.PONGHUB_KEY_PREFIX ?? process.env.KEY_PREFIX ?? "";
// --if-empty: leave existing data alone (used by scripts/dev.mjs on startup).
const IF_EMPTY = process.argv.includes("--if-empty");
const datasetFlag = process.argv.find((arg) => arg.startsWith("--dataset"));
const DATASET = datasetFlag?.includes("=")
  ? datasetFlag.split("=")[1]
  : datasetFlag
    ? process.argv[process.argv.indexOf(datasetFlag) + 1]
    : "office";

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
    await writeAccounts(kv, KEY_PREFIX, accounts, await hashSeedPassword(SEED_PASSWORD));

    console.info(
      `Seeded ${DATASET}: ${players.length} players and ${matches.length} matches into ${REDIS_URL} (prefix: "${KEY_PREFIX}"), ` +
        `${accounts.users.length} accounts (password: ${SEED_PASSWORD}) and ${accounts.leagues.length + 1} leagues.`,
    );
  } finally {
    await client.disconnect();
  }
};

seed().catch((error) => {
  console.error("Failed to seed local Redis:", error);
  process.exitCode = 1;
});
