// Stands in for lib/server/redis.ts in integration tests, so everything above
// it (redis-client parsing, KvStorage normalization, services, route
// handlers) runs for real. Mimics Upstash: values round-trip through JSON and
// come back deserialized.
//
// This is the only file that knows how the app talks to Redis. If the storage
// layer starts using other commands, extend this fake; the tests themselves
// only go through HTTP (see api.ts) and seed.ts.

const store = new Map<string, string>();
const expiresAt = new Map<string, number>();
// How long releasing the account lock takes to answer (fakeRedisStore.slowAccountLockReleases).
let accountLockReleaseMs = 0;

// Keys set with PX vanish once their time is up, like in Redis.
function expire(key: string) {
  const at = expiresAt.get(key);
  if (at !== undefined && at <= Date.now()) {
    store.delete(key);
    expiresAt.delete(key);
  }
}

const client = {
  async get<T>(key: string): Promise<T | null> {
    expire(key);
    const raw = store.get(key);
    return raw === undefined ? null : (JSON.parse(raw) as T);
  },
  async set<T>(key: string, value: T): Promise<unknown> {
    store.set(key, JSON.stringify(value));
    expiresAt.delete(key);
    return "OK";
  },
  async type(key: string): Promise<string> {
    expire(key);
    return store.has(key) ? "string" : "none";
  },
  json: {
    async get(): Promise<unknown> {
      throw new Error("RedisJSON is not available in the fake");
    },
  },
  // SET key token NX PX ttlMs
  async acquireLock(key: string, token: string, ttlMs: number): Promise<boolean> {
    expire(key);
    if (store.has(key)) return false;
    store.set(key, JSON.stringify(token));
    expiresAt.set(key, Date.now() + ttlMs);
    return true;
  },
  // The release Lua script: DEL key only if it still holds token.
  async releaseLock(key: string, token: string): Promise<void> {
    expire(key);
    if (store.get(key) === JSON.stringify(token)) {
      store.delete(key);
      expiresAt.delete(key);
    }
    if (accountLockReleaseMs && key.endsWith("auth:lock:writes")) await new Promise((resolve) => setTimeout(resolve, accountLockReleaseMs));
  },
  async countHit(key: string, ttlMs: number): Promise<number> {
    expire(key);
    const count = Number(store.has(key) ? JSON.parse(store.get(key)!) : 0) + 1;
    store.set(key, JSON.stringify(count));
    if (count === 1) expiresAt.set(key, Date.now() + ttlMs);
    return count;
  },
  async readCounter(key: string): Promise<{ count: number; msLeft: number }> {
    expire(key);
    const at = expiresAt.get(key);
    return { count: store.has(key) ? Number(JSON.parse(store.get(key)!)) : 0, msLeft: at === undefined ? 0 : at - Date.now() };
  },
  async del(key: string): Promise<void> {
    store.delete(key);
    expiresAt.delete(key);
  },
};

export const redisRead = client;
export const redisWrite = client;
export const kvDebugEnabled = () => false;
export const kvDebug = () => {};

export const fakeRedisStore = {
  clear: () => {
    store.clear();
    expiresAt.clear();
    accountLockReleaseMs = 0;
  },
  /**
   * Releasing the account lock frees it at once but answers `ms` later, so
   * whatever the request does next comes late (#448): another request's account
   * write runs in between, as it could when two requests arrive together.
   */
  slowAccountLockReleases: (ms: number) => {
    accountLockReleaseMs = ms;
  },
  getRaw: (key: string): unknown => {
    const raw = store.get(key);
    return raw === undefined ? undefined : JSON.parse(raw);
  },
  setRaw: (key: string, value: unknown) => store.set(key, JSON.stringify(value)),
  keys: (): string[] => [...store.keys()],
  deleteRaw: (key: string) => {
    store.delete(key);
    expiresAt.delete(key);
  },
};

/**
 * The fake as scripts/move-legacy-league-steps.mjs talks to Redis (#413): the
 * stored text as is, COPY, TYPE and the same lock the app takes.
 */
export const fakeRedisCommands = {
  type: (key: string) => client.type(key),
  get: async (key: string): Promise<string | null> => {
    expire(key);
    return store.get(key) ?? null;
  },
  set: async (key: string, text: string): Promise<void> => {
    store.set(key, text);
    expiresAt.delete(key);
  },
  // COPY from to REPLACE
  copy: async (from: string, to: string): Promise<boolean> => {
    expire(from);
    const text = store.get(from);
    if (text === undefined) return false;
    store.set(to, text);
    expiresAt.delete(to);
    return true;
  },
  del: (key: string) => client.del(key),
  acquireLock: (key: string, token: string, ttlMs: number) => client.acquireLock(key, token, ttlMs),
  releaseLock: (key: string, token: string) => client.releaseLock(key, token),
};
