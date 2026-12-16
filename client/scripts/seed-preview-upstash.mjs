/**
 * Seeds the preview: keys in Upstash through the REST API: the office dataset
 * (seed-data.mjs) in the legacy league, plus its accounts and leagues
 * (seed-accounts.mjs), replacing the previous seed's and keeping accounts
 * people made on previews. No real emails: example.com only.
 * Requires KV_REST_API_URL and KV_REST_API_TOKEN env vars.
 *
 * Usage (pull production creds first):
 *   vercel env pull --environment production --yes .env.production.local
 *   pnpm redis:seed:preview
 *   rm .env.production.local
 */
import { SEED_PASSWORD, buildAccounts } from "./seed-accounts.mjs";
import { buildDataset } from "./seed-data.mjs";
import { hashSeedPassword, writeAccounts } from "./seed-writer.mjs";

const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;
const KEY_PREFIX = "preview:";

if (!KV_URL || !KV_TOKEN) {
  console.error("Missing KV_REST_API_URL or KV_REST_API_TOKEN. Run: vercel env pull --environment production --yes .env.production.local");
  process.exitCode = 1;
  process.exit();
}

/** One Redis command through Upstash's REST API; answers its result. */
async function command(...args) {
  const res = await fetch(KV_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${KV_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(`${args[0]} ${args[1]} failed: ${JSON.stringify(data)}`);
  return data.result;
}

const kv = {
  get: async (key) => {
    const raw = await command("GET", key);
    if (raw === null || raw === undefined) return null;
    // The auth:email:* and auth:github:* indexes hold the user id as a plain string, not JSON.
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  },
  set: async (key, value) => {
    const result = await command("SET", key, JSON.stringify(value));
    if (result !== "OK") throw new Error(`SET ${key} answered ${JSON.stringify(result)}`);
  },
  del: (key) => command("DEL", key),
};

const seed = async () => {
  const { players, matches, seasons } = buildDataset("office");
  await kv.set(`${KEY_PREFIX}players`, players);
  await kv.set(`${KEY_PREFIX}matches`, matches);
  await kv.set(`${KEY_PREFIX}seasons`, seasons);

  const accounts = buildAccounts("office");
  await writeAccounts(kv, KEY_PREFIX, accounts, await hashSeedPassword(SEED_PASSWORD));

  console.info(
    `Seeded ${players.length} players, ${matches.length} matches, ${seasons.length} seasons, ` +
      `${accounts.users.length} accounts and ${accounts.leagues.length + 1} leagues into ${KV_URL} (prefix: "${KEY_PREFIX}").`,
  );
};

seed().catch((error) => {
  console.error("Failed to seed preview Upstash:", error);
  process.exitCode = 1;
});
