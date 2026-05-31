import { describe, expect, it, vi } from "vitest";
import type { KvStorage } from "@/lib/server/storage";
import type { SeasonsService } from "@/lib/server/services/seasons";
import type { PlayerRecord } from "@/lib/server/types";
import type { Match } from "@/lib/types";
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

describe("PlayerService.recalculateStats", () => {
  it("returns computed ELO and match stats without any Redis calls", async () => {
    const savePlayers = vi.fn().mockResolvedValue(undefined);
    const storage = {
      loadPlayers: vi.fn().mockResolvedValue([
        { id: 1, name: "Alice", seasons: {}, tournamentWinner: false },
        { id: 2, name: "Bob", seasons: {}, tournamentWinner: false },
      ]),
      savePlayers,
    } as unknown as KvStorage;

    const service = await PlayerService.create(storage, createSeasonStub());
    savePlayers.mockClear();

    const matches: Match[] = [
      { id: 1, recordedAt: "2024-01-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 5] },
      { id: 2, recordedAt: "2024-01-02T00:00:00.000Z", playerIds: [1, 2], winnerId: 2, scores: [5, 11] },
    ];

    const result = service.recalculateStats(matches);

    expect(savePlayers).not.toHaveBeenCalled();

    const alice = result.get(1);
    const bob = result.get(2);

    expect(alice).toBeDefined();
    expect(alice!.wins).toBe(1);
    expect(alice!.losses).toBe(1);
    expect(alice!.matchesPlayed).toBe(2);
    expect(typeof alice!.finalElo).toBe("number");
    expect(alice!.seasonId).toBe("1");

    expect(bob).toBeDefined();
    expect(bob!.wins).toBe(1);
    expect(bob!.losses).toBe(1);
    expect(bob!.matchesPlayed).toBe(2);
    expect(typeof bob!.finalElo).toBe("number");
  });

  it("applies computed stats to in-memory player state without persisting", async () => {
    const savePlayers = vi.fn().mockResolvedValue(undefined);
    const storage = {
      loadPlayers: vi.fn().mockResolvedValue([
        { id: 1, name: "Alice", seasons: {}, tournamentWinner: false },
        { id: 2, name: "Bob", seasons: {}, tournamentWinner: false },
      ]),
      savePlayers,
    } as unknown as KvStorage;

    const service = await PlayerService.create(storage, createSeasonStub());
    savePlayers.mockClear();

    const matches: Match[] = [
      { id: 1, recordedAt: "2024-01-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 5] },
    ];

    const result = service.recalculateStats(matches);
    service.applyStats(result);

    expect(savePlayers).not.toHaveBeenCalled();

    const players = service.listPlayers();
    const alice = players.find((p) => p.id === 1);
    expect(alice?.seasons["1"]?.wins).toBe(1);
    expect(alice?.seasons["1"]?.losses).toBe(0);
  });
});

describe("PlayerService.buildHeadToHead", () => {
  const createService = async (players: { id: number; name: string }[]) => {
    const storage = {
      loadPlayers: vi.fn().mockResolvedValue(players.map((p) => ({ ...p, seasons: {} }))),
      savePlayers: vi.fn().mockResolvedValue(undefined),
    } as unknown as KvStorage;
    return PlayerService.create(storage, createSeasonStub());
  };

  it("includes computed win rates in the result", async () => {
    const service = await createService([
      { id: 1, name: "Alice" },
      { id: 2, name: "Bob" },
    ]);

    const matches: Match[] = [
      { id: 1, recordedAt: "2024-01-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 5] },
      { id: 2, recordedAt: "2024-01-02T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 7] },
      { id: 3, recordedAt: "2024-01-03T00:00:00.000Z", playerIds: [1, 2], winnerId: 2, scores: [9, 11] },
    ];

    const result = service.buildHeadToHead(1, 2, matches);

    expect(result.totalMatches).toBe(3);
    expect(result.playerOneWins).toBe(2);
    expect(result.playerTwoWins).toBe(1);
    expect(result.playerOneWinRate).toBeCloseTo(2 / 3);
    expect(result.playerTwoWinRate).toBeCloseTo(1 / 3);
  });

  it("returns zero win rates when no matches have been played", async () => {
    const service = await createService([
      { id: 1, name: "Alice" },
      { id: 2, name: "Bob" },
    ]);

    const result = service.buildHeadToHead(1, 2, []);

    expect(result.totalMatches).toBe(0);
    expect(result.playerOneWinRate).toBe(0);
    expect(result.playerTwoWinRate).toBe(0);
    expect(result.lastGame).toBeNull();
  });

  it("win rates sum to 1 when all matches are played", async () => {
    const service = await createService([
      { id: 1, name: "Alice" },
      { id: 2, name: "Bob" },
    ]);

    const matches: Match[] = [
      { id: 1, recordedAt: "2024-01-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 5] },
      { id: 2, recordedAt: "2024-01-02T00:00:00.000Z", playerIds: [1, 2], winnerId: 2, scores: [5, 11] },
    ];

    const result = service.buildHeadToHead(1, 2, matches);
    expect(result.playerOneWinRate + result.playerTwoWinRate).toBeCloseTo(1);
  });
});
