// Seeds local Redis: `pnpm redis:seed [-- --dataset <office|stress|empty>] [--if-empty]`.
// Datasets live in seed-data.mjs. Overwrites players, matches and seasons
// under PONGHUB_KEY_PREFIX (the per-worktree namespace, see worktree-env.mjs).
import { createClient } from "redis";
import { buildDataset } from "./seed-data.mjs";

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
  const client = createClient({ url: REDIS_URL });

  try {
    await client.connect();

    if (IF_EMPTY && (await client.exists(`${KEY_PREFIX}players`))) {
      return;
    }

    await client.set(`${KEY_PREFIX}players`, JSON.stringify(players));
    await client.set(`${KEY_PREFIX}matches`, JSON.stringify(matches));
    await client.set(`${KEY_PREFIX}seasons`, JSON.stringify(seasons));

    console.info(
      `Seeded ${DATASET}: ${players.length} players and ${matches.length} matches into ${REDIS_URL} (prefix: "${KEY_PREFIX}").`,
    );
  } finally {
    await client.disconnect();
  }
};

seed().catch((error) => {
  console.error("Failed to seed local Redis:", error);
  process.exitCode = 1;
});
