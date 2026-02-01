import { describe, expect, it, vi } from "vitest";
import type { KvStorage } from "@/lib/server/storage";
import type { SeasonsService } from "@/lib/server/services/seasons";
import type { PlayerRecord } from "@/lib/server/types";
import { PlayerService } from "@/lib/server/services/players";

const createSeasonStub = (): SeasonsService =>
  ({
    getActiveSeason: () => ({
      id: 1,
      name: null,
      startDate: null,
      endDate: null,
      isActive: true,
      mmr: {
        initialRating: 400,
        baseCoefficient: 32,
        minMargin: 2,
        maxMargin: 11,
      },
    }),
  }) as SeasonsService;

describe("PlayerService normalization", () => {
  it("strips legacy achievement fields and persists the cleaned record", async () => {
    const rawPlayers = [
      {
        id: 1,
        name: "Ada",
        seasons: {},
        achievement_unlocked: ["hot-streak"],
        achievements: [{ id: "hot-streak" }],
        title: "Ace",
      },
    ] as unknown as PlayerRecord[];

    const savePlayers = vi.fn().mockResolvedValue(undefined);
    const storage = {
      loadPlayers: vi.fn().mockResolvedValue(rawPlayers),
      savePlayers,
    } as unknown as KvStorage;

    const service = await PlayerService.create(storage, createSeasonStub());
    const players = service.listPlayers();

    const serialized = players[0] as Record<string, unknown>;
    expect(serialized).toBeDefined();
    expect("achievement_unlocked" in serialized).toBe(false);
    expect("achievements" in serialized).toBe(false);
    expect("title" in serialized).toBe(false);

    expect(savePlayers).toHaveBeenCalledTimes(1);
    const saved = (savePlayers.mock.calls[0]?.[0] as PlayerRecord[]) ?? [];
    expect(saved[0]).toBeDefined();
    expect("achievement_unlocked" in (saved[0] as Record<string, unknown>)).toBe(false);
    expect("achievements" in (saved[0] as Record<string, unknown>)).toBe(false);
    expect("title" in (saved[0] as Record<string, unknown>)).toBe(false);
  });
});
