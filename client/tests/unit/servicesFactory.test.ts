import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/redis", () => ({
  redisRead: { get: vi.fn().mockResolvedValue(null), type: vi.fn(), json: { get: vi.fn() } },
  redisWrite: { set: vi.fn().mockResolvedValue("OK") },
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
