import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/redis", () => ({
  redisRead: { get: vi.fn().mockResolvedValue(null), type: vi.fn(), json: { get: vi.fn() } },
  redisWrite: {
    set: vi.fn().mockResolvedValue("OK"),
    acquireLock: vi.fn().mockResolvedValue(true),
    releaseLock: vi.fn().mockResolvedValue(undefined),
  },
  kvDebug: vi.fn(),
  kvDebugEnabled: vi.fn(() => false),
}));

describe("getServices init", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("does not call recalculateAndPersistStats on init", async () => {
    const { PlayerService } = await import("@/lib/server/services/players");
    const spy = vi
      .spyOn(PlayerService.prototype, "recalculateAndPersistStats")
      .mockResolvedValue(undefined);

    const { getServices } = await import("@/lib/server/services/factory");
    await getServices();

    // Mutations own ELO propagation — factory must not call it on every rebuild
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("getServices", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("builds fresh services on every call so no request sees stale data", async () => {
    const { getServices } = await import("@/lib/server/services/factory");

    const first = await getServices();
    const second = await getServices();

    expect(second).not.toBe(first);
    expect(second.storage).not.toBe(first.storage);
  });
});

describe("services for a group", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("reads the legacy group's unprefixed keys by default", async () => {
    const redis = (await import("@/lib/server/redis")) as unknown as { redisRead: { get: ReturnType<typeof vi.fn> } };
    const { getServices } = await import("@/lib/server/services/factory");

    await getServices();

    expect(redis.redisRead.get).toHaveBeenCalledWith("players");
    expect(redis.redisRead.get).not.toHaveBeenCalledWith("g:b:players");
  });

  it("reads only the given group's keys", async () => {
    const redis = (await import("@/lib/server/redis")) as unknown as { redisRead: { get: ReturnType<typeof vi.fn> } };
    const { getServices } = await import("@/lib/server/services/factory");
    const { groupRef } = await import("@/lib/server/groups");

    await getServices(groupRef("b"));

    const keys = redis.redisRead.get.mock.calls.map(([key]) => key);
    expect(keys).toContain("g:b:players");
    expect(keys.every((key) => String(key).startsWith("g:b:"))).toBe(true);
  });

  it("writes under the given group's lock", async () => {
    const redis = (await import("@/lib/server/redis")) as unknown as {
      redisWrite: { set: ReturnType<typeof vi.fn>; acquireLock: ReturnType<typeof vi.fn> };
    };
    const { withWriteLock } = await import("@/lib/server/services/factory");
    const { groupRef } = await import("@/lib/server/groups");

    await withWriteLock(async ({ storage }) => storage.saveTournaments([]), groupRef("b"));

    const lockCalls = redis.redisWrite.acquireLock.mock.calls;
    expect(redis.redisWrite.set).toHaveBeenCalledWith("g:b:tournaments", []);
    expect(lockCalls.map(([key]) => key)).toEqual(["g:b:lock:writes"]);
  });
});
