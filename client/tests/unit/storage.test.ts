import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryRedisClient } from "@/lib/server/redis-client";
import { KvStorage } from "@/lib/server/storage";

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

describe("KvStorage key prefixing", () => {
  const originalVercelEnv = process.env.VERCEL_ENV;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (originalVercelEnv === undefined) {
      delete process.env.VERCEL_ENV;
    } else {
      process.env.VERCEL_ENV = originalVercelEnv;
    }
  });

  it("uses preview: prefix when VERCEL_ENV is preview", async () => {
    process.env.VERCEL_ENV = "preview";
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue([]);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();
    await storage.loadMatches();

    expect(redis.redisRead.get).toHaveBeenCalledWith("preview:matches");
  });

  it("uses no prefix when VERCEL_ENV is production", async () => {
    process.env.VERCEL_ENV = "production";
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue([]);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();
    await storage.loadMatches();

    expect(redis.redisRead.get).toHaveBeenCalledWith("matches");
  });

  it("uses no prefix when VERCEL_ENV is unset", async () => {
    delete process.env.VERCEL_ENV;
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue([]);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();
    await storage.loadMatches();

    expect(redis.redisRead.get).toHaveBeenCalledWith("matches");
  });
});

describe("KvStorage loadList resilience", () => {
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

  it("returns an empty list when stored value is an empty string", async () => {
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue("");

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    const matches = await storage.loadMatches();

    expect(matches).toEqual([]);
    expect(redis.redisRead.json.get).not.toHaveBeenCalled();
  });

  it("recovers via RedisJSON when the stored value is malformed JSON", async () => {
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue("{");
    const recoveredRaw = [
      {
        id: 1,
        recorded_at: "2025-01-01T00:00:00.000Z",
        players: [1, 2],
        winner: 1,
        scores: [11, 9],
      },
    ];
    const expectedNormalized = [
      {
        id: 1,
        recordedAt: "2025-01-01T00:00:00.000Z",
        playerIds: [1, 2],
        winnerId: 1,
        scores: [11, 9],
      },
    ];
    redis.redisRead.json.get.mockResolvedValue(recoveredRaw);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    const matches = await storage.loadMatches();

    expect(matches).toEqual(expectedNormalized);
    expect(redis.redisRead.json.get).toHaveBeenCalledWith("matches");
  });

  it("returns an empty list when malformed JSON cannot be recovered", async () => {
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue("{bad-json");
    redis.redisRead.json.get.mockRejectedValue(new Error("no json"));

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    await expect(storage.loadMatches()).resolves.toEqual([]);
  });

  it("bypasses the cache when loading fresh matches", async () => {
    const redis = await getRedisMocks();
    const cachedMatchesRaw = [
      {
        id: 1,
        recorded_at: "2025-01-01T00:00:00.000Z",
        players: [1, 2],
        winner: 1,
        scores: [11, 9],
      },
    ];
    const freshMatchesRaw = [
      {
        id: 2,
        recorded_at: "2025-01-02T00:00:00.000Z",
        players: [2, 3],
        winner: 2,
        scores: [11, 8],
      },
    ];
    const freshMatchesExpected = [
      {
        id: 2,
        recordedAt: "2025-01-02T00:00:00.000Z",
        playerIds: [2, 3],
        winnerId: 2,
        scores: [11, 8],
      },
    ];

    redis.redisRead.get.mockResolvedValueOnce(cachedMatchesRaw);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    const initialCalls = redis.redisRead.get.mock.calls.length;
    await storage.loadMatches();
    expect(redis.redisRead.get.mock.calls.length).toBe(initialCalls + 1);

    redis.redisRead.get.mockResolvedValueOnce(freshMatchesRaw);

    const bypassed = await storage.loadMatchesFresh();

    expect(bypassed).toEqual(freshMatchesExpected);
    expect(redis.redisRead.get.mock.calls.length).toBe(initialCalls + 2);
  });

  it("updates the cache after a bypassed read", async () => {
    const redis = await getRedisMocks();
    const cachedMatchesRaw = [
      {
        id: 3,
        recorded_at: "2025-01-03T00:00:00.000Z",
        players: [3, 4],
        winner: 3,
        scores: [11, 7],
      },
    ];
    const freshMatchesRaw = [
      {
        id: 4,
        recorded_at: "2025-01-04T00:00:00.000Z",
        players: [4, 5],
        winner: 5,
        scores: [9, 11],
      },
    ];
    const freshMatchesExpected = [
      {
        id: 4,
        recordedAt: "2025-01-04T00:00:00.000Z",
        playerIds: [4, 5],
        winnerId: 5,
        scores: [9, 11],
      },
    ];

    redis.redisRead.get.mockResolvedValueOnce(cachedMatchesRaw);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    await storage.loadMatches();

    redis.redisRead.get.mockResolvedValueOnce(freshMatchesRaw);
    const bypassed = await storage.loadMatchesFresh();
    expect(bypassed).toEqual(freshMatchesExpected);

    redis.redisRead.get.mockClear();

    const cachedAfterBypass = await storage.loadMatches();
    expect(cachedAfterBypass).toEqual(freshMatchesExpected);
    expect(redis.redisRead.get).not.toHaveBeenCalled();
  });
});

describe("KvStorage with InMemoryRedisClient", () => {
  it("round-trips data without a Redis connection", async () => {
    const storage = new KvStorage(new InMemoryRedisClient());
    const match = {
      id: 1,
      recordedAt: "2025-01-01T00:00:00.000Z",
      playerIds: [1, 2] as [number, number],
      winnerId: 1,
      scores: [11, 9] as [number, number],
    };

    await storage.saveMatches([match]);
    const loaded = await storage.loadMatches();

    expect(loaded).toEqual([match]);
  });

  it("returns empty list for keys that have not been written", async () => {
    const storage = new KvStorage(new InMemoryRedisClient());
    expect(await storage.loadMatches()).toEqual([]);
    expect(await storage.loadPlayers()).toEqual([]);
    expect(await storage.loadSeasons()).toEqual([]);
    expect(await storage.loadTournaments()).toEqual([]);
  });

  it("each KvStorage instance with its own InMemoryRedisClient is isolated", async () => {
    const storageA = new KvStorage(new InMemoryRedisClient());
    const storageB = new KvStorage(new InMemoryRedisClient());
    const match = {
      id: 42,
      recordedAt: "2025-06-01T00:00:00.000Z",
      playerIds: [3, 4] as [number, number],
      winnerId: 3,
      scores: [11, 5] as [number, number],
    };

    await storageA.saveMatches([match]);

    expect(await storageA.loadMatches()).toEqual([match]);
    expect(await storageB.loadMatches()).toEqual([]);
  });
});
