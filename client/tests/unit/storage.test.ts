import { beforeEach, describe, expect, it, vi } from "vitest";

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

describe("KvStorage loadList resilience", () => {
  beforeEach(() => {
    vi.resetModules();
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
});
