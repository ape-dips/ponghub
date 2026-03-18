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
  return { redisRead, redisWrite };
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
    const recovered = [
      {
        id: 1,
        played_at: "2025-01-01T00:00:00.000Z",
        players: [1, 2],
        winner: 1,
        scores: [11, 9],
      },
    ];
    redis.redisRead.json.get.mockResolvedValue(recovered);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    const matches = await storage.loadMatches();

    expect(matches).toEqual(recovered);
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
    const cachedMatches = [
      {
        id: 1,
        played_at: "2025-01-01T00:00:00.000Z",
        players: [1, 2],
        winner: 1,
        scores: [11, 9],
      },
    ];
    const freshMatches = [
      {
        id: 2,
        played_at: "2025-01-02T00:00:00.000Z",
        players: [2, 3],
        winner: 2,
        scores: [11, 8],
      },
    ];

    redis.redisRead.get.mockResolvedValueOnce(cachedMatches);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    const initialCalls = redis.redisRead.get.mock.calls.length;
    await storage.loadMatches();
    expect(redis.redisRead.get.mock.calls.length).toBe(initialCalls + 1);

    redis.redisRead.get.mockResolvedValueOnce(freshMatches);

    const bypassed = await storage.loadMatchesFresh();

    expect(bypassed).toEqual(freshMatches);
    expect(redis.redisRead.get.mock.calls.length).toBe(initialCalls + 2);
  });

  it("updates the cache after a bypassed read", async () => {
    const redis = await getRedisMocks();
    const cachedMatches = [
      {
        id: 3,
        played_at: "2025-01-03T00:00:00.000Z",
        players: [3, 4],
        winner: 3,
        scores: [11, 7],
      },
    ];
    const freshMatches = [
      {
        id: 4,
        played_at: "2025-01-04T00:00:00.000Z",
        players: [4, 5],
        winner: 5,
        scores: [9, 11],
      },
    ];

    redis.redisRead.get.mockResolvedValueOnce(cachedMatches);

    const { KvStorage } = await import("@/lib/server/storage");
    const storage = new KvStorage();

    await storage.loadMatches();

    redis.redisRead.get.mockResolvedValueOnce(freshMatches);
    const bypassed = await storage.loadMatchesFresh();
    expect(bypassed).toEqual(freshMatches);

    redis.redisRead.get.mockClear();

    const cachedAfterBypass = await storage.loadMatches();
    expect(cachedAfterBypass).toEqual(freshMatches);
    expect(redis.redisRead.get).not.toHaveBeenCalled();
  });
});
