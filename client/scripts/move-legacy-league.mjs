// Moves the legacy league's data to a normal league (#413, part of #334); the
// steps are in move-legacy-league-steps.mjs, the runbook in
// docs/move-legacy-league.md. A dry run unless given --apply.
//
//   pnpm league:move-legacy -- --target <local|preview|production> [--apply]
//
// --target is required, so it never runs against production by accident:
//   local       local Redis (REDIS_URL, else redis://localhost:6379) under this
//               worktree's prefix (PONGHUB_KEY_PREFIX overrides), for a rehearsal
//   preview     the preview: keys in production's Upstash
//   production  production's own keys, no prefix
// preview and production need KV_REST_API_URL and KV_REST_API_TOKEN, from
// .env.production.local (vercel env pull --environment production), which the
// package script loads when it exists.
import { pathToFileURL } from "node:url";
import { Redis } from "@upstash/redis";
import { createClient } from "redis";
import { moveLegacyLeague } from "./move-legacy-league-steps.mjs";
import { currentWorktreeEnv, seedTarget } from "./worktree-env.mjs";

const USAGE = "Usage: pnpm league:move-legacy -- --target <local|preview|production> [--apply]";
// Compare-and-delete in one step, as lib/server/redis.ts releases the app's lock.
const RELEASE_LOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

/** --target and --apply from argv; throws on anything else. */
export function parseArgs(argv) {
  const args = argv.filter((arg) => arg !== "--");
  let target = null;
  let apply = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--dry-run") apply = false;
    else if (arg === "--target") target = args[++i] ?? null;
    else if (arg.startsWith("--target=")) target = arg.slice("--target=".length);
    else throw new Error(`Unknown argument ${JSON.stringify(arg)}. ${USAGE}`);
  }
  if (!["local", "preview", "production"].includes(target)) throw new Error(`Give the target explicitly. ${USAGE}`);
  if (args.includes("--apply") && args.includes("--dry-run")) throw new Error(`--apply or --dry-run, not both. ${USAGE}`);
  return { target, apply };
}

/**
 * The local target's Redis: REDIS_URL, else the default. Refuses any other host,
 * since .env.production.local may hold production's REDIS_URL.
 */
export function localRedisUrl(redisUrl) {
  const url = redisUrl?.trim() || "redis://localhost:6379";
  const { hostname } = new URL(url);
  if (!["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname)) {
    throw new Error(`--target local only uses Redis on this machine, not ${hostname}. Use --target preview or production for Upstash.`);
  }
  return url;
}

/** The store over Upstash's REST API, in stored text (no automatic JSON parsing). */
function upstashStore(url, token) {
  const redis = new Redis({ url, token, automaticDeserialization: false });
  return {
    type: (key) => redis.type(key),
    get: (key) => redis.get(key),
    set: async (key, text) => void (await redis.set(key, text)),
    copy: async (from, to) => [1, "1", "COPIED"].includes(await redis.copy(from, to, { replace: true })),
    del: async (key) => void (await redis.del(key)),
    acquireLock: async (key, value, ttlMs) => (await redis.set(key, value, { nx: true, px: ttlMs })) === "OK",
    releaseLock: async (key, value) => void (await redis.eval(RELEASE_LOCK_SCRIPT, [key], [value])),
  };
}

/** The store over local Redis (node-redis), which answers stored text as is. */
function localStore(client) {
  return {
    type: (key) => client.type(key),
    get: (key) => client.get(key),
    set: async (key, text) => void (await client.set(key, text)),
    copy: async (from, to) => (await client.copy(from, to, { REPLACE: true })) === 1,
    del: async (key) => void (await client.del(key)),
    acquireLock: async (key, value, ttlMs) =>
      (await client.set(key, value, { condition: "NX", expiration: { type: "PX", value: ttlMs } })) === "OK",
    releaseLock: async (key, value) => void (await client.eval(RELEASE_LOCK_SCRIPT, { keys: [key], arguments: [value] })),
  };
}

async function main() {
  const { target, apply } = parseArgs(process.argv.slice(2));

  if (target === "local") {
    const url = localRedisUrl(process.env.REDIS_URL);
    const { keyPrefix } = seedTarget(process.env, currentWorktreeEnv());
    console.info(`Target: local Redis ${url}, prefix ${JSON.stringify(keyPrefix)}${apply ? "" : " (dry run)"}`);
    const client = createClient({ url });
    await client.connect();
    try {
      await moveLegacyLeague(localStore(client), { prefix: keyPrefix, apply });
    } finally {
      await client.disconnect();
    }
    return;
  }

  const url = process.env.KV_REST_API_URL?.trim();
  const token = process.env.KV_REST_API_TOKEN?.trim();
  if (!url || !token) {
    throw new Error("Missing KV_REST_API_URL or KV_REST_API_TOKEN. Run: vercel env pull --environment production --yes .env.production.local");
  }
  const prefix = target === "preview" ? "preview:" : "";
  console.info(`Target: ${target}, Upstash ${new URL(url).host}, prefix ${JSON.stringify(prefix)}${apply ? "" : " (dry run)"}`);
  await moveLegacyLeague(upstashStore(url, token), { prefix, apply });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
