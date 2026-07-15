import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type RedisMock = {
  redisRead: {
    get: ReturnType<typeof vi.fn>;
    type: ReturnType<typeof vi.fn>;
    json: {
      get: ReturnType<typeof vi.fn>;
    };
  };
  redisWrite: {
    set: ReturnType<typeof vi.fn>;
  };
};

vi.mock("@/lib/server/redis", () => {
  const redisRead = {
    get: vi.fn(),
    type: vi.fn(),
    json: {
      get: vi.fn(),
    },
  };
  const redisWrite = {
    set: vi.fn(),
  };
  return { redisRead, redisWrite, kvDebug: vi.fn(), kvDebugEnabled: vi.fn(() => false) };
});

const getRedisMocks = async (): Promise<RedisMock> => {
  return (await import("@/lib/server/redis")) as RedisMock;
};

describe("KvStorage cache invalidation", () => {
  const memoryCacheEnv = process.env.PONGHUB_ENABLE_MEMORY_CACHE;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.PONGHUB_ENABLE_MEMORY_CACHE = "1";
  });

  afterEach(() => {
    if (memoryCacheEnv === undefined) {
      delete process.env.PONGHUB_ENABLE_MEMORY_CACHE;
    } else {
      process.env.PONGHUB_ENABLE_MEMORY_CACHE = memoryCacheEnv;
    }
  });

  it("has clearListCache method", async () => {
    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();
    expect(typeof storage.clearListCache).toBe("function");
  });

  it("has clearRelatedCaches method", async () => {
    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();
    expect(typeof storage.clearRelatedCaches).toBe("function");
  });

  it("clearListCache allows cache to be invalidated for a specific key", async () => {
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue(JSON.stringify([{ id: 1, name: "Alice" }]));

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    // Load players to populate cache
    const first = await storage.loadPlayers();
    expect(first).toEqual([{ id: 1, name: "Alice" }]);

    // Clear the specific cache
    storage.clearListCache("players");

    // After clearing, the next load should refetch from Redis
    const second = await storage.loadPlayers();
    expect(redis.redisRead.get).toHaveBeenCalledTimes(2);
    expect(second).toEqual([{ id: 1, name: "Alice" }]);
  });

  it("clearRelatedCaches invalidates both players and matches caches", async () => {
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue(JSON.stringify([]));

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    // Load data
    await storage.loadPlayers();
    await storage.loadMatches();

    // Clear all related caches
    storage.clearRelatedCaches();

    // Next loads should refetch from Redis
    await storage.loadPlayers();
    await storage.loadMatches();

    // Verify Redis was called twice for each (once before clear, once after)
    expect(redis.redisRead.get).toHaveBeenCalledTimes(4);
  });
});
