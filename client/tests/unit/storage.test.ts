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
  return (await import("@/lib/server/redis")) as unknown as RedisMock;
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
    delete process.env.PONGHUB_KEY_PREFIX;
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
  it("uses PONGHUB_KEY_PREFIX locally so parallel worktrees get their own data", async () => {
    delete process.env.VERCEL_ENV;
    process.env.PONGHUB_KEY_PREFIX = "wt-a:";
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue([]);

    const { KvStorage } = await import("@/lib/server/storage");
    await new KvStorage().loadMatches();

    expect(redis.redisRead.get).toHaveBeenCalledWith("wt-a:matches");
  });

  it("ignores PONGHUB_KEY_PREFIX on Vercel so a stray env var can't hide production data", async () => {
    process.env.VERCEL_ENV = "production";
    process.env.PONGHUB_KEY_PREFIX = "wt-a:";
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue([]);

    const { KvStorage } = await import("@/lib/server/storage");
    await new KvStorage().loadMatches();

    expect(redis.redisRead.get).toHaveBeenCalledWith("matches");
  });
});

describe("KvStorage loadList resilience", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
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

  // An empty list would hide the data and let the next write replace it (#141, #142).
  it("refuses to read malformed JSON that cannot be recovered", async () => {
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue("{bad-json");
    redis.redisRead.json.get.mockRejectedValue(new Error("no json"));

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    await expect(storage.loadMatches()).rejects.toThrow("matches could not be read: it isn't a JSON list");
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

    await storage.withWriteLock(() => storage.saveMatches([match]));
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

    await storageA.withWriteLock(() => storageA.saveMatches([match]));

    expect(await storageA.loadMatches()).toEqual([match]);
    expect(await storageB.loadMatches()).toEqual([]);
  });
});
