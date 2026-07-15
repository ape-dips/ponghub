import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/redis", () => ({
  redisRead: { get: vi.fn().mockResolvedValue(null), type: vi.fn(), json: { get: vi.fn() } },
  redisWrite: { set: vi.fn().mockResolvedValue("OK") },
  kvDebug: vi.fn(),
  kvDebugEnabled: vi.fn(() => false),
}));

describe("buildServices", () => {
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

describe("invalidateServices", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("resets the services promise so the next call rebuilds from scratch", async () => {
    const { getServices, invalidateServices } = await import("@/lib/server/services/factory");

    const first = await getServices();
    await invalidateServices();
    const second = await getServices();

    expect(second).not.toBe(first);
  });

  it("calls clearRelatedCaches on the storage before resetting", async () => {
    const { getServices, invalidateServices } = await import("@/lib/server/services/factory");

    const { storage } = await getServices();
    const clearSpy = vi.spyOn(storage, "clearRelatedCaches");

    await invalidateServices();

    expect(clearSpy).toHaveBeenCalledOnce();
  });

  it("is safe to call when services have not been built yet", async () => {
    const { invalidateServices, getServices } = await import("@/lib/server/services/factory");

    // Should not throw when called before getServices()
    await expect(invalidateServices()).resolves.toBeUndefined();

    // getServices should still work after
    await expect(getServices()).resolves.toBeDefined();
  });

  it("is safe to call multiple times in a row", async () => {
    const { getServices, invalidateServices } = await import("@/lib/server/services/factory");

    await getServices();
    await invalidateServices();
    await invalidateServices();
    await invalidateServices();

    await expect(getServices()).resolves.toBeDefined();
  });
});
