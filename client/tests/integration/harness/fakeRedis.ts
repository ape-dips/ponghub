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
  },
  getRaw: (key: string): unknown => {
    const raw = store.get(key);
    return raw === undefined ? undefined : JSON.parse(raw);
  },
  setRaw: (key: string, value: unknown) => store.set(key, JSON.stringify(value)),
};
