// Deletes every key in one Redis namespace, for test servers that must start
// from nothing, like CI's fresh Redis. The accounts e2e server uses it on start
// (scripts/e2e-server.mjs --accounts), so its accounts and attempt counters
// don't carry over to the next local run (#294): ~9 sign-ups a run against
// 10 per IP per hour made a second run within the hour fail with 429.
//
// Local Redis only: callers check KV_USE_LOCAL_REDIS first.
import { createClient } from "redis";

/** The KEYS pattern for everything under `prefix`, with Redis glob characters escaped. */
export const prefixPattern = (prefix) => {
  // An empty prefix would match every key in the database, other worktrees' included.
  if (!prefix) throw new Error("Refusing to clear an empty Redis prefix");
  return `${prefix.replace(/[*?[\]\\^]/g, "\\$&")}*`;
};

/** Deletes every key under `prefix`; answers how many there were. */
export const clearPrefix = async (client, prefix) => {
  const keys = await client.keys(prefixPattern(prefix));
  if (keys.length) await client.del(keys);
  return keys.length;
};

/** Connects to `url`, clears `prefix` and disconnects. */
export const clearLocalPrefix = async (url, prefix) => {
  const client = createClient({ url });
  await client.connect();
  try {
    return await clearPrefix(client, prefix);
  } finally {
    await client.disconnect();
  }
};
