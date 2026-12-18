/**
 * Seeds the preview: keys in Upstash through the REST API: the office dataset
 * (seed-data.mjs) in the legacy league, plus its accounts and leagues
 * (seed-accounts.mjs), replacing the previous seed's and keeping accounts
 * people made on previews. No real emails: example.com only.
 *
 * Two stores, two environments: the preview: keys live in production's Upstash
 * (KV_REST_API_URL and KV_REST_API_TOKEN, from .env.production.local, which the
 * package script loads), while the accounts' emails and passwords go into the
 * previews' own Neon database, which only the Preview environment has (#356).
 * That URL comes from PREVIEW_DATABASE_URL, else from DATABASE_URL_UNPOOLED or
 * DATABASE_URL in .env.preview.local. It never takes production's database.
 *
 * Usage (pull both environments first):
 *   vercel env pull --environment production --yes .env.production.local
 *   vercel env pull --environment preview --yes .env.preview.local
 *   pnpm redis:seed:preview
 *   rm .env.production.local .env.preview.local
 */
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { SEED_PASSWORD, buildAccounts } from "./seed-accounts.mjs";
import { seedAuthUsersAt } from "./seed-auth-users.mjs";
import { buildDataset } from "./seed-data.mjs";
import { writeAccounts } from "./seed-writer.mjs";

const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;
const KEY_PREFIX = "preview:";
const PREVIEW_ENV_FILE = ".env.preview.local";

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

if (!KV_URL || !KV_TOKEN) {
  fail("Missing KV_REST_API_URL or KV_REST_API_TOKEN. Run: vercel env pull --environment production --yes .env.production.local");
}

/** The previews' database: never one of production's (loaded into process.env from .env.production.local). */
const previewDatabaseUrl = () => {
  const preview = existsSync(PREVIEW_ENV_FILE) ? parseEnv(readFileSync(PREVIEW_ENV_FILE, "utf8")) : {};
  const url = process.env.PREVIEW_DATABASE_URL?.trim() || preview.DATABASE_URL_UNPOOLED?.trim() || preview.DATABASE_URL?.trim();
  if (!url) {
    fail(`Missing the previews' database. Run: vercel env pull --environment preview --yes ${PREVIEW_ENV_FILE} (or set PREVIEW_DATABASE_URL)`);
  }
  const production = [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED].map((value) => value?.trim()).filter(Boolean);
  if (production.includes(url)) fail("The previews' database URL is production's. Refusing to seed it.");
  return url;
};
const DATABASE_URL = previewDatabaseUrl();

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
    // The auth:github:* index (and auth:email:* from seeds before #356) hold the user id as a plain string, not JSON.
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
  const written = await seedAuthUsersAt(DATABASE_URL, accounts);
  await writeAccounts(kv, KEY_PREFIX, accounts);

  console.info(
    `Seeded ${players.length} players, ${matches.length} matches, ${seasons.length} seasons, ` +
      `${accounts.users.length} accounts and ${accounts.leagues.length + 1} leagues into ${KV_URL} (prefix: "${KEY_PREFIX}"), ` +
      `${written} of them with password ${SEED_PASSWORD} in the previews' database (${new URL(DATABASE_URL).host}).`,
  );
};

seed().catch((error) => {
  console.error("Failed to seed preview Upstash:", error);
  process.exitCode = 1;
});
