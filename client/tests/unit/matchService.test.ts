import { describe, expect, it, vi } from "vitest";
import type { KvStorage } from "@/lib/server/storage";
import type { Match } from "@/lib/types";
import { MatchService } from "@/lib/server/services/matches";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeMatch(id: number): Match {
  return {
    id,
    recordedAt: "2024-01-01T00:00:00.000Z",
    playerIds: [1, 2],
    winnerId: 1,
    scores: [11, 7],
  };
}

function makeStubs(existingMatches: Match[] = []) {
  const matches = [...existingMatches];

  const storage = {
    loadMatches: vi.fn().mockResolvedValue(matches),
    loadMatchesFresh: vi.fn().mockResolvedValue(matches),
    saveMatches: vi.fn().mockResolvedValue(undefined),
  } as unknown as KvStorage;

  const recalculateAndPersistStats = vi.fn().mockResolvedValue(undefined);
  const recalculateAndApplyStats = vi.fn();

  const playerService = {
    getPlayer: (id: number) => (id === 1 || id === 2 ? { id } : undefined),
    recalculateAndPersistStats,
    recalculateAndApplyStats,
    serializeForMatchPreview: vi.fn(),
    buildHeadToHead: vi.fn(),
    currentSeasonId: vi.fn().mockReturnValue(1),
  };

  return { storage, playerService, recalculateAndPersistStats, recalculateAndApplyStats };
}

async function createService(stubs: ReturnType<typeof makeStubs>, existing: Match[] = []) {
  const storage = {
    ...stubs.storage,
    loadMatches: vi.fn().mockResolvedValue([...existing]),
  } as unknown as KvStorage;
  return MatchService.create(storage, stubs.playerService);
}

const validPayload = {
  playerOneId: 1,
  playerTwoId: 2,
  winnerId: 1,
  scores: [11, 7],
};

// ─── persistWithRollback — storage failure ─────────────────────────────────────

describe("persistWithRollback rollback on storage failure", () => {
  it("recordMatch: restores in-memory matches when saveMatches throws", async () => {
    const stubs = makeStubs();
    const svc = await createService(stubs);

    const storageError = new Error("Redis write failed");
    vi.mocked(stubs.storage.saveMatches).mockRejectedValueOnce(storageError);

    await expect(svc.recordMatch(validPayload)).rejects.toThrow();
    expect(svc.matches).toHaveLength(0);
  });

  it("updateMatch: restores in-memory matches when saveMatches throws", async () => {
    const existing = [makeMatch(1)];
    const stubs = makeStubs(existing);
    const svc = await createService(stubs, existing);

    const storageError = new Error("Redis write failed");
    vi.mocked(stubs.storage.saveMatches).mockRejectedValueOnce(storageError);

    await expect(svc.updateMatch(1, validPayload)).rejects.toThrow();
    expect(svc.matches).toHaveLength(1);
    expect(svc.matches[0].id).toBe(1);
    expect(svc.matches[0].scores).toEqual([11, 7]);
    expect(svc.matches[0].winnerId).toBe(1);
    expect(svc.matches[0].playerIds).toEqual([1, 2]);
  });

  it("deleteMatch: restores in-memory matches when saveMatches throws", async () => {
    const existing = [makeMatch(1)];
    const stubs = makeStubs(existing);
    const svc = await createService(stubs, existing);

    const storageError = new Error("Redis write failed");
    vi.mocked(stubs.storage.saveMatches).mockRejectedValueOnce(storageError);

    await expect(svc.deleteMatch(1)).rejects.toThrow();
    expect(svc.matches).toHaveLength(1);
    expect(svc.matches[0].id).toBe(1);
  });
});

// ─── persistWithRollback — player stats failure ───────────────────────────────

describe("persistWithRollback rollback on recalculateAndPersistStats failure", () => {
  it("recordMatch: restores matches and re-persists when recalculateAndPersistStats throws", async () => {
    const stubs = makeStubs();
    const svc = await createService(stubs);

    const statsError = new Error("Stats update failed");
    stubs.recalculateAndPersistStats.mockRejectedValueOnce(statsError);

    await expect(svc.recordMatch(validPayload)).rejects.toThrow("Stats update failed");
    expect(svc.matches).toHaveLength(0);
    expect(stubs.recalculateAndApplyStats).toHaveBeenCalledWith(svc.matches);
    // saveMatches called twice: once for the record, once for the rollback re-persist
    expect(stubs.storage.saveMatches).toHaveBeenCalledTimes(2);
  });

  it("deleteMatch: restores matches and re-persists when recalculateAndPersistStats throws", async () => {
    const existing = [makeMatch(1)];
    const stubs = makeStubs(existing);
    const svc = await createService(stubs, existing);

    const statsError = new Error("Stats update failed");
    stubs.recalculateAndPersistStats.mockRejectedValueOnce(statsError);

    await expect(svc.deleteMatch(1)).rejects.toThrow("Stats update failed");
    expect(svc.matches).toHaveLength(1);
    expect(svc.matches[0].id).toBe(1);
    expect(stubs.recalculateAndApplyStats).toHaveBeenCalledWith(svc.matches);
    expect(stubs.storage.saveMatches).toHaveBeenCalledTimes(2);
  });

  it("updateMatch: restores matches and re-persists when recalculateAndPersistStats throws", async () => {
    const existing = [makeMatch(1)];
    const stubs = makeStubs(existing);
    const svc = await createService(stubs, existing);

    const updatedPayload = { playerOneId: 1, playerTwoId: 2, winnerId: 2, scores: [7, 11] };
    const statsError = new Error("Stats update failed");
    stubs.recalculateAndPersistStats.mockRejectedValueOnce(statsError);

    await expect(svc.updateMatch(1, updatedPayload)).rejects.toThrow("Stats update failed");
    expect(svc.matches).toHaveLength(1);
    expect(svc.matches[0].winnerId).toBe(1);
    expect(svc.matches[0].scores).toEqual([11, 7]);
    expect(stubs.recalculateAndApplyStats).toHaveBeenCalledWith(svc.matches);
    expect(stubs.storage.saveMatches).toHaveBeenCalledTimes(2);
  });
});

// ─── Happy path sanity checks ─────────────────────────────────────────────────

describe("MatchService happy path", () => {
  it("recordMatch: adds match to in-memory list and persists", async () => {
    const stubs = makeStubs();
    const svc = await createService(stubs);

    const match = await svc.recordMatch(validPayload);
    expect(match.id).toBe(1);
    expect(svc.matches).toHaveLength(1);
    expect(stubs.storage.saveMatches).toHaveBeenCalledTimes(1);
    expect(stubs.recalculateAndPersistStats).toHaveBeenCalledTimes(1);
  });

  it("updateMatch: updates the match in-memory and persists", async () => {
    const existing = [makeMatch(1)];
    const stubs = makeStubs(existing);
    const svc = await createService(stubs, existing);

    const updated = await svc.updateMatch(1, { ...validPayload, winnerId: 2, scores: [7, 11] });
    expect(updated.winnerId).toBe(2);
    expect(updated.scores).toEqual([7, 11]);
    expect(svc.matches[0]).toBe(updated);
    expect(stubs.storage.saveMatches).toHaveBeenCalledTimes(1);
  });

  it("deleteMatch: removes the match from in-memory list and persists", async () => {
    const existing = [makeMatch(1), makeMatch(2)];
    const stubs = makeStubs(existing);
    const svc = await createService(stubs, existing);

    await svc.deleteMatch(1);
    expect(svc.matches).toHaveLength(1);
    expect(svc.matches[0].id).toBe(2);
    expect(stubs.storage.saveMatches).toHaveBeenCalledTimes(1);
  });
});
