import { describe, expect, it, vi } from "vitest";
import type { KvStorage } from "@/lib/server/storage";
import type { Match } from "@/lib/types";
import { MatchService } from "@/lib/server/services/matches";

const makeMatch = (id: number): Match => ({
  id,
  recordedAt: `2024-01-0${id}T00:00:00.000Z`,
  playerIds: [1, 2],
  winnerId: 1,
  scores: [11, 5],
});

const makeStorageStub = (matches: Match[] = []) => ({
  loadMatches: vi.fn().mockResolvedValue(matches),
  loadMatchesFresh: vi.fn().mockResolvedValue(matches),
  saveMatches: vi.fn().mockResolvedValue(undefined),
  loadPlayers: vi.fn().mockResolvedValue([]),
  savePlayers: vi.fn().mockResolvedValue(undefined),
  clearListCache: vi.fn(),
  clearRelatedCaches: vi.fn(),
});

const makePlayerServiceStub = () => ({
  getPlayer: vi.fn((id: number) => (id === 1 || id === 2 ? { id } : undefined)),
  recalculateAndPersistStats: vi.fn().mockResolvedValue(undefined),
  recalculateAndApplyStats: vi.fn(),
  serializeForMatchPreview: vi.fn(),
  buildHeadToHead: vi.fn(),
  currentSeasonId: vi.fn().mockReturnValue(1),
});

async function createService(
  matches: Match[],
  storageOverrides?: Partial<ReturnType<typeof makeStorageStub>>,
) {
  const storage = { ...makeStorageStub(matches), ...storageOverrides } as unknown as KvStorage;
  const playerService = makePlayerServiceStub();
  const service = await MatchService.create(storage, playerService);
  return { service, storage, playerService };
}

// ─── recalculateAndPersistStats call-count invariant ────────────────────────

describe("MatchService.recordMatch — stats recalc", () => {
  it("calls recalculateAndPersistStats exactly once", async () => {
    const { service, playerService } = await createService([]);

    await service.recordMatch({ playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [11, 5] });

    expect(playerService.recalculateAndPersistStats).toHaveBeenCalledTimes(1);
  });

  it("passes the updated match list to recalculateAndPersistStats", async () => {
    const { service, playerService } = await createService([]);

    await service.recordMatch({ playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [11, 5] });

    const [matchesPassed] = playerService.recalculateAndPersistStats.mock.calls[0] as [Match[]];
    expect(matchesPassed).toHaveLength(1);
    expect(matchesPassed[0].playerIds).toEqual([1, 2]);
  });
});

describe("MatchService.updateMatch — stats recalc", () => {
  it("calls recalculateAndPersistStats exactly once", async () => {
    const { service, playerService } = await createService([makeMatch(1)]);

    await service.updateMatch(1, { playerOneId: 1, playerTwoId: 2, winnerId: 2, scores: [5, 11] });

    expect(playerService.recalculateAndPersistStats).toHaveBeenCalledTimes(1);
  });
});

describe("MatchService.deleteMatch — stats recalc", () => {
  it("calls recalculateAndPersistStats exactly once", async () => {
    const { service, playerService } = await createService([makeMatch(1)]);

    await service.deleteMatch(1);

    expect(playerService.recalculateAndPersistStats).toHaveBeenCalledTimes(1);
  });

  it("passes the match list without the deleted match", async () => {
    const { service, playerService } = await createService([makeMatch(1), makeMatch(2)]);

    await service.deleteMatch(1);

    const [matchesPassed] = playerService.recalculateAndPersistStats.mock.calls[0] as [Match[]];
    expect(matchesPassed).toHaveLength(1);
    expect(matchesPassed[0].id).toBe(2);
  });
});

// ─── deleteMatch — full behaviour ───────────────────────────────────────────

describe("MatchService.deleteMatch", () => {
  it("removes the match from the in-memory list", async () => {
    const { service } = await createService([makeMatch(1), makeMatch(2)]);

    await service.deleteMatch(1);

    expect(service.getMatches().map((m) => m.id)).toEqual([2]);
  });

  it("persists the updated matches list after deletion", async () => {
    const { service, storage } = await createService([makeMatch(1), makeMatch(2)]);

    await service.deleteMatch(1);

    expect(storage.saveMatches).toHaveBeenCalledOnce();
    const saved = (storage.saveMatches as ReturnType<typeof vi.fn>).mock.calls[0][0] as Match[];
    expect(saved.map((m) => m.id)).toEqual([2]);
  });

  it("recalculates and persists player stats after deletion", async () => {
    const { service, playerService } = await createService([makeMatch(1), makeMatch(2)]);

    await service.deleteMatch(1);

    expect(playerService.recalculateAndPersistStats).toHaveBeenCalledOnce();
    const statsMatches = (playerService.recalculateAndPersistStats as ReturnType<typeof vi.fn>)
      .mock.calls[0][0] as Match[];
    expect(statsMatches.map((m) => m.id)).toEqual([2]);
  });

  it("throws NotFoundError for an unknown match ID", async () => {
    const { service } = await createService([makeMatch(1)]);

    await expect(service.deleteMatch(999)).rejects.toThrow(/not found/i);
  });

  it("rolls back the removal when saveMatches fails", async () => {
    const saveError = new Error("disk full");
    const { service } = await createService([makeMatch(1), makeMatch(2)], {
      saveMatches: vi.fn().mockRejectedValue(saveError),
    });

    await expect(service.deleteMatch(1)).rejects.toThrow("disk full");

    expect(service.getMatches().map((m) => m.id)).toEqual([1, 2]);
  });

  it("rolls back and re-persists when recalculateAndPersistStats fails after deletion", async () => {
    const statsError = new Error("stats failed");
    const saveMatches = vi.fn().mockResolvedValue(undefined);
    const storage = { ...makeStorageStub([makeMatch(1), makeMatch(2)]), saveMatches } as unknown as KvStorage;
    const playerService = makePlayerServiceStub();
    (playerService.recalculateAndPersistStats as ReturnType<typeof vi.fn>).mockRejectedValue(statsError);

    const service = await MatchService.create(storage, playerService);
    await expect(service.deleteMatch(1)).rejects.toThrow("stats failed");

    expect(service.getMatches().map((m) => m.id)).toEqual([1, 2]);
    expect(saveMatches).toHaveBeenCalledTimes(2);
  });
});

// ─── listMatches ─────────────────────────────────────────────────────────────

describe("MatchService.listMatches", () => {
  it("returns matches sorted by recordedAt descending", async () => {
    const matches = [
      { ...makeMatch(1), recordedAt: "2024-01-01T00:00:00.000Z" },
      { ...makeMatch(2), recordedAt: "2024-01-03T00:00:00.000Z" },
      { ...makeMatch(3), recordedAt: "2024-01-02T00:00:00.000Z" },
    ];
    const { service } = await createService(matches);

    const listed = service.listMatches();

    expect(listed.map((m) => m.id)).toEqual([2, 3, 1]);
  });

  it("does not mutate the underlying matches array", async () => {
    const { service } = await createService([makeMatch(1), makeMatch(2)]);

    const before = service.getMatches().length;
    service.listMatches();
    expect(service.getMatches().length).toBe(before);
  });
});

// ─── recordMatch ─────────────────────────────────────────────────────────────

describe("MatchService.recordMatch", () => {
  it("assigns a sequential ID and appends to matches", async () => {
    const { service } = await createService([makeMatch(1), makeMatch(2)]);

    const payload = { playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [11, 7] };
    const match = await service.recordMatch(payload);

    expect(match.id).toBe(3);
    expect(service.getMatches()).toHaveLength(3);
  });

  it("persists and recalculates stats after recording", async () => {
    const { service, storage, playerService } = await createService([makeMatch(1)]);

    await service.recordMatch({ playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [11, 7] });

    expect(storage.saveMatches).toHaveBeenCalledOnce();
    expect(playerService.recalculateAndPersistStats).toHaveBeenCalledOnce();
  });

  it("rolls back on saveMatches failure", async () => {
    const { service } = await createService([makeMatch(1)], {
      loadMatchesFresh: vi.fn().mockResolvedValue([makeMatch(1)]),
      saveMatches: vi.fn().mockRejectedValue(new Error("write error")),
    });

    await expect(
      service.recordMatch({ playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [11, 7] }),
    ).rejects.toThrow("write error");

    expect(service.getMatches()).toHaveLength(1);
  });
});

// ─── updateMatch — rollback ──────────────────────────────────────────────────

describe("MatchService.updateMatch — rollback", () => {
  it("restores in-memory matches when saveMatches throws", async () => {
    const { service } = await createService([makeMatch(1)], {
      saveMatches: vi.fn().mockRejectedValue(new Error("write error")),
    });

    await expect(
      service.updateMatch(1, { playerOneId: 1, playerTwoId: 2, winnerId: 2, scores: [5, 11] }),
    ).rejects.toThrow("write error");

    expect(service.getMatches()).toHaveLength(1);
    expect(service.getMatches()[0].winnerId).toBe(1);
  });

  it("restores matches and re-persists when recalculateAndPersistStats throws", async () => {
    const saveMatches = vi.fn().mockResolvedValue(undefined);
    const storage = { ...makeStorageStub([makeMatch(1)]), saveMatches } as unknown as KvStorage;
    const playerService = makePlayerServiceStub();
    (playerService.recalculateAndPersistStats as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("stats failed"),
    );

    const service = await MatchService.create(storage, playerService);
    await expect(
      service.updateMatch(1, { playerOneId: 1, playerTwoId: 2, winnerId: 2, scores: [5, 11] }),
    ).rejects.toThrow("stats failed");

    expect(service.getMatches()).toHaveLength(1);
    expect(service.getMatches()[0].winnerId).toBe(1);
    expect(saveMatches).toHaveBeenCalledTimes(2);
  });
});
