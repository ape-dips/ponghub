import { describe, expect, it, vi } from "vitest";
import type { KvStorage } from "@/lib/server/storage";
import type { Match } from "@/lib/types";
import { MatchService } from "@/lib/server/services/matches";

const makeMatch = (id: number): Match => ({
  id,
  recordedAt: "2024-01-01T00:00:00.000Z",
  playerIds: [1, 2],
  winnerId: 1,
  scores: [11, 5],
});

const createStorageStub = (matches: Match[] = []): KvStorage => ({
  loadMatches: vi.fn().mockResolvedValue(matches),
  loadMatchesFresh: vi.fn().mockResolvedValue(matches),
  saveMatches: vi.fn().mockResolvedValue(undefined),
  loadPlayers: vi.fn().mockResolvedValue([]),
  savePlayers: vi.fn().mockResolvedValue(undefined),
  clearListCache: vi.fn(),
  clearRelatedCaches: vi.fn(),
}) as unknown as KvStorage;

const createPlayerServiceStub = () => ({
  getPlayer: vi.fn((id: number) => (id === 1 || id === 2 ? { id } : undefined)),
  recalculateAndPersistStats: vi.fn().mockResolvedValue(undefined),
  recalculateAndApplyStats: vi.fn(),
  serializeForMatchPreview: vi.fn(),
  buildHeadToHead: vi.fn(),
  currentSeasonId: vi.fn().mockReturnValue(1),
});

describe("MatchService.recordMatch", () => {
  it("calls recalculateAndPersistStats exactly once", async () => {
    const storage = createStorageStub();
    const playerService = createPlayerServiceStub();
    const service = await MatchService.create(storage, playerService);

    await service.recordMatch({ playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [11, 5] });

    expect(playerService.recalculateAndPersistStats).toHaveBeenCalledTimes(1);
  });

  it("passes the updated match list to recalculateAndPersistStats", async () => {
    const storage = createStorageStub();
    const playerService = createPlayerServiceStub();
    const service = await MatchService.create(storage, playerService);

    await service.recordMatch({ playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [11, 5] });

    const [matchesPassed] = playerService.recalculateAndPersistStats.mock.calls[0] as [Match[]];
    expect(matchesPassed).toHaveLength(1);
    expect(matchesPassed[0].playerIds).toEqual([1, 2]);
  });
});

describe("MatchService.updateMatch", () => {
  it("calls recalculateAndPersistStats exactly once", async () => {
    const existing = makeMatch(1);
    const storage = createStorageStub([existing]);
    const playerService = createPlayerServiceStub();
    const service = await MatchService.create(storage, playerService);

    await service.updateMatch(1, { playerOneId: 1, playerTwoId: 2, winnerId: 2, scores: [5, 11] });

    expect(playerService.recalculateAndPersistStats).toHaveBeenCalledTimes(1);
  });
});

describe("MatchService.deleteMatch", () => {
  it("calls recalculateAndPersistStats exactly once", async () => {
    const existing = makeMatch(1);
    const storage = createStorageStub([existing]);
    const playerService = createPlayerServiceStub();
    const service = await MatchService.create(storage, playerService);

    await service.deleteMatch(1);

    expect(playerService.recalculateAndPersistStats).toHaveBeenCalledTimes(1);
  });

  it("passes the match list without the deleted match", async () => {
    const storage = createStorageStub([makeMatch(1), makeMatch(2)]);
    const playerService = createPlayerServiceStub();
    const service = await MatchService.create(storage, playerService);

    await service.deleteMatch(1);

    const [matchesPassed] = playerService.recalculateAndPersistStats.mock.calls[0] as [Match[]];
    expect(matchesPassed).toHaveLength(1);
    expect(matchesPassed[0].id).toBe(2);
  });
});
