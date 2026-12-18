/**
 * Seeds the preview: keys in Upstash through the REST API: the office dataset
 * (seed-data.mjs) in the legacy league, and no accounts (#398). Previews are
 * public, so a seeded account with a known password would let anyone with a
 * preview URL sign in; the owner signs up their own there. It takes away the
 * accounts and second league an earlier preview seed wrote (seedPreview() in
 * seed-writer.mjs) and keeps the accounts people made.
 *
 * The preview: keys live in production's Upstash (KV_REST_API_URL and
 * KV_REST_API_TOKEN, from .env.production.local, which the package script loads).
 *
 * Usage:
 *   vercel env pull --environment production --yes .env.production.local
 *   pnpm redis:seed:preview
 *   rm .env.production.local
 */
import { seedPreview } from "./seed-writer.mjs";

const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;
const KEY_PREFIX = "preview:";

if (!KV_URL || !KV_TOKEN) {
  console.error("Missing KV_REST_API_URL or KV_REST_API_TOKEN. Run: vercel env pull --environment production --yes .env.production.local");
  process.exit(1);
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
  const { players, matches, seasons } = await seedPreview(kv, KEY_PREFIX);
  console.info(
    `Seeded ${players.length} players, ${matches.length} matches and ${seasons.length} seasons into ${KV_URL} (prefix: "${KEY_PREFIX}"), no accounts.`,
  );
};

seed().catch((error) => {
  console.error("Failed to seed preview Upstash:", error);
  process.exitCode = 1;
});
