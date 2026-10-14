// Stands in for lib/server/redis.ts in integration tests, so everything above
// it (redis-client parsing, KvStorage normalization, services, route
// handlers) runs for real. Mimics Upstash: values round-trip through JSON and
// come back deserialized.
//
// This is the only file that knows how the app talks to Redis. If the storage
// layer starts using other commands, extend this fake; the tests themselves
// only go through HTTP (see api.ts) and seed.ts.

const store = new Map<string, string>();

const client = {
  async get<T>(key: string): Promise<T | null> {
    const raw = store.get(key);
    return raw === undefined ? null : (JSON.parse(raw) as T);
  },
  async set<T>(key: string, value: T): Promise<unknown> {
    store.set(key, JSON.stringify(value));
    return "OK";
  },
  async type(key: string): Promise<string> {
    return store.has(key) ? "string" : "none";
  },
  json: {
    async get(): Promise<unknown> {
      throw new Error("RedisJSON is not available in the fake");
    },
  },
};

export const redisRead = client;
export const redisWrite = client;
export const kvDebugEnabled = () => false;
export const kvDebug = () => {};

export const fakeRedisStore = {
  clear: () => store.clear(),
  getRaw: (key: string): unknown => {
    const raw = store.get(key);
    return raw === undefined ? undefined : JSON.parse(raw);
  },
  setRaw: (key: string, value: unknown) => store.set(key, JSON.stringify(value)),
};
