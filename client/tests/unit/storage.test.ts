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

  it("puts a group's namespace after the environment prefix", async () => {
    process.env.VERCEL_ENV = "preview";
    const redis = await getRedisMocks();
    redis.redisRead.get.mockResolvedValue([]);

    const { KvStorage } = await import("@/lib/server/storage");
    await new KvStorage(undefined, { namespace: "g:k7f2:" }).loadMatches();

    expect(redis.redisRead.get).toHaveBeenCalledWith("preview:g:k7f2:matches");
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

describe("KvStorage group namespaces", () => {
  const match = {
    id: 7,
    recordedAt: "2026-12-01T00:00:00.000Z",
    playerIds: [1, 2] as [number, number],
    winnerId: 2,
    scores: [8, 11] as [number, number],
  };

  async function saveEverything(storage: KvStorage) {
    await storage.withWriteLock(async () => {
      await storage.savePlayers([]);
      await storage.saveMatches([match]);
      await storage.saveLastMatchId(7);
      await storage.saveSeasons([]);
      await storage.saveTournaments([]);
    });
  }

  it("keeps today's key names when there is no namespace (the legacy group)", async () => {
    const client = new InMemoryRedisClient();
    await saveEverything(new KvStorage(client));

    for (const key of ["players", "matches", "matches:lastId", "seasons", "tournaments"]) {
      expect(await client.get(key), key).not.toBeNull();
    }
  });

  it("stores a namespaced group's lists under its prefix", async () => {
    const client = new InMemoryRedisClient();
    await saveEverything(new KvStorage(client, { namespace: "g:b:" }));

    for (const key of ["players", "matches", "matches:lastId", "seasons", "tournaments"]) {
      expect(await client.get(`g:b:${key}`), key).not.toBeNull();
      expect(await client.get(key), key).toBeNull();
    }
  });

  it("never shows one group's data to another", async () => {
    const client = new InMemoryRedisClient();
    const groupA = new KvStorage(client, { namespace: "g:a:" });
    const groupB = new KvStorage(client, { namespace: "g:b:" });
    const legacy = new KvStorage(client);

    await groupA.withWriteLock(async () => {
      await groupA.saveMatches([match]);
      await groupA.saveLastMatchId(7);
    });

    expect(await groupA.loadMatches()).toEqual([match]);
    expect(await groupB.loadMatches()).toEqual([]);
    expect(await groupB.loadLastMatchId()).toBe(0);
    expect(await legacy.loadMatches()).toEqual([]);
  });
});
