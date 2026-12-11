import { describe, expect, it, vi } from "vitest";
import type { KvStorage } from "@/lib/server/storage";
import type { PlayerService } from "@/lib/server/services/players";
import type { SeasonsService } from "@/lib/server/services/seasons";
import type { MatchService } from "@/lib/server/services/matches";
import type { Match, Tournament } from "@/lib/types";
import { TournamentService } from "@/lib/server/services/tournaments";

// ─── Stubs ───────────────────────────────────────────────────────────────────

const player = (id: number, elo = 1000) => ({
  id,
  name: `Player ${id}`,
  seasons: { "1": { finalElo: elo, wins: 0, losses: 0, matchups: {} } },
});

function makeStubs(playerIds: number[] = [1, 2, 3, 4, 5, 6]) {
  const players = playerIds.map((id, i) => player(id, 1000 - i * 50));

  const playerService = {
    getPlayer: (id: number) => players.find((p) => p.id === id),
    listPlayers: () => players,
  } as unknown as PlayerService;

  const seasonsService = {
    getActiveSeason: () => ({ id: 1, name: null, startDate: null, endDate: null, isActive: true }),
  } as unknown as SeasonsService;

  const saveTournaments = vi.fn().mockResolvedValue(undefined);
  const storage = {
    loadTournaments: vi.fn().mockResolvedValue([]),
    saveTournaments,
  } as unknown as KvStorage;

  let matchIdCounter = 100;
  const deleteMatch = vi.fn().mockResolvedValue(undefined);
  const recordMatch = vi.fn().mockImplementation(() =>
    Promise.resolve({ id: ++matchIdCounter } as Match),
  );
  const matchService = { recordMatch, deleteMatch } as unknown as MatchService;

  return { playerService, seasonsService, storage, saveTournaments, matchService, recordMatch, deleteMatch };
}

async function createService(stubs: ReturnType<typeof makeStubs>, existing: Tournament[] = []) {
  const s = {
    ...stubs.storage,
    loadTournaments: vi.fn().mockResolvedValue(existing),
  } as unknown as KvStorage;
  return TournamentService.create(s, stubs.playerService, stubs.seasonsService, stubs.matchService);
}

// ─── Bracket generation ───────────────────────────────────────────────────────

describe("bracket generation", () => {
  it("2 players → 1 final match, no byes", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Test", [1, 2]);

    expect(t.matches).toHaveLength(1);
    const [final] = t.matches;
    expect(final.isBye).toBe(false);
    expect(final.round).toBe(0);
    expect(final.winnerId).toBeUndefined();
  });

  it("4 players → 4 matches (2 semifinals, the final and third place), no byes", async () => {
    const stubs = makeStubs([1, 2, 3, 4]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Test", [1, 2, 3, 4]);

    expect(t.matches).toHaveLength(4);
    const round0 = t.matches.filter((m) => m.round === 0);
    const round1 = t.matches.filter((m) => m.round === 1);
    expect(round0).toHaveLength(2);
    expect(round1.map((m) => m.thirdPlace ?? false)).toEqual([false, true]);
    expect(round0.every((m) => !m.isBye)).toBe(true);
  });

  it("6 players → top 2 seeds get byes, others play round 0", async () => {
    const stubs = makeStubs([1, 2, 3, 4, 5, 6]);
    const svc = await createService(stubs);
    // participantIds sent in ELO order; service re-sorts them — they're already sorted here
    const t = await svc.createTournament("Test", [1, 2, 3, 4, 5, 6]);

    const byes = t.matches.filter((m) => m.isBye);
    const round0Real = t.matches.filter((m) => m.round === 0 && !m.isBye);

    // bracketSize = 8; byes = 2 → 2 bye matches + 2 real round-0 matches
    expect(byes).toHaveLength(2);
    expect(round0Real).toHaveLength(2);
  });

  it("bye matches have winnerId set and auto-advance into round 1", async () => {
    const stubs = makeStubs([1, 2, 3, 4, 5, 6]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Test", [1, 2, 3, 4, 5, 6]);

    const byes = t.matches.filter((m) => m.isBye);
    for (const bye of byes) {
      expect(bye.winnerId).toBe(bye.playerOneId);
    }

    // Their winners should already appear as playerOneId/Two in round-1 matches
    const round1 = t.matches.filter((m) => m.round === 1);
    const byeWinnerIds = byes.map((b) => b.winnerId);
    const round1Players = round1.flatMap((m) => [m.playerOneId, m.playerTwoId]);
    for (const id of byeWinnerIds) {
      expect(round1Players).toContain(id);
    }
  });

  it("8 players → clean bracket with no byes", async () => {
    const stubs = makeStubs([1, 2, 3, 4, 5, 6, 7, 8]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Test", [1, 2, 3, 4, 5, 6, 7, 8]);

    expect(t.matches).toHaveLength(8); // 4 + 2 + 1, and third place
    expect(t.matches.some((m) => m.isBye)).toBe(false);
  });
});

// ─── createTournament validation ─────────────────────────────────────────────

describe("createTournament", () => {
  it("rejects an empty name", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    await expect(svc.createTournament("  ", [1, 2])).rejects.toThrow(/name is required/i);
  });

  it("rejects fewer than 2 participants", async () => {
    const stubs = makeStubs([1]);
    const svc = await createService(stubs);
    await expect(svc.createTournament("Test", [1])).rejects.toThrow(/at least 2/i);
  });

  it("rejects unknown player ids", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    await expect(svc.createTournament("Test", [1, 99])).rejects.toThrow(/player 99 not found/i);
  });

  it("persists the tournament to storage", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    await svc.createTournament("Office Open", [1, 2]);
    expect(stubs.saveTournaments).toHaveBeenCalledTimes(1);
    const saved = stubs.saveTournaments.mock.calls[0]?.[0] as Tournament[];
    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toBe("Office Open");
    expect(saved[0]?.status).toBe("active");
  });
});

// ─── recordMatchResult ────────────────────────────────────────────────────────

describe("recordMatchResult", () => {
  async function setupWithTournament() {
    const stubs = makeStubs([1, 2, 3, 4]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Test", [1, 2, 3, 4]);

    // Reload service with the saved tournament so storage.loadTournaments returns it
    const saved = stubs.saveTournaments.mock.calls[0]?.[0] as Tournament[];
    const svc2 = await TournamentService.create(
      { loadTournaments: vi.fn().mockResolvedValue(saved), saveTournaments: stubs.saveTournaments } as unknown as KvStorage,
      stubs.playerService,
      stubs.seasonsService,
      stubs.matchService,
    );

    return { stubs, tournament: t, svc: svc2 };
  }

  it("sets winnerId, scores, format on the match", async () => {
    const { tournament, svc } = await setupWithTournament();
    const match = tournament.matches.find((m) => m.round === 0 && !m.isBye)!;
    const winnerId = match.playerOneId!;

    const updated = await svc.recordMatchResult(
      tournament.id, match.id, winnerId, [[11, 7]], "bo1",
    );

    const recorded = updated.matches.find((m) => m.id === match.id)!;
    expect(recorded.winnerId).toBe(winnerId);
    expect(recorded.scores).toEqual([[11, 7]]);
    expect(recorded.format).toBe("bo1");
  });

  it("advances winner into the correct next-round slot", async () => {
    const { tournament, svc } = await setupWithTournament();
    const match = tournament.matches.find((m) => m.round === 0 && m.position === 0 && !m.isBye)!;
    const winnerId = match.playerOneId!;

    const updated = await svc.recordMatchResult(
      tournament.id, match.id, winnerId, [[11, 9]], "bo1",
    );

    const nextRound = updated.matches.find((m) => m.round === 1 && m.position === 0)!;
    // position 0 is even → fills playerOneId of next match
    expect(nextRound.playerOneId).toBe(winnerId);
  });

  it("completes tournament and sets winnerId when final is decided", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Final Only", [1, 2]);

    const saved = stubs.saveTournaments.mock.calls[0]?.[0] as Tournament[];
    const svc2 = await TournamentService.create(
      { loadTournaments: vi.fn().mockResolvedValue(saved), saveTournaments: stubs.saveTournaments } as unknown as KvStorage,
      stubs.playerService,
      stubs.seasonsService,
      stubs.matchService,
    );

    const final = t.matches[0]!;
    const winnerId = final.playerOneId!;

    const updated = await svc2.recordMatchResult(
      t.id, final.id, winnerId, [[11, 5]], "bo1",
    );

    expect(updated.status).toBe("completed");
    expect(updated.winnerId).toBe(winnerId);
  });

  it("creates one match record per game played in the series", async () => {
    const { stubs, tournament, svc } = await setupWithTournament();
    const match = tournament.matches.find((m) => m.round === 0 && !m.isBye)!;

    await svc.recordMatchResult(
      tournament.id, match.id, match.playerOneId!, [[11, 7], [9, 11], [11, 8]], "bo3",
    );

    // All 3 games recorded, not just the deciding one
    expect(stubs.recordMatch).toHaveBeenCalledTimes(3);
    const calls = stubs.recordMatch.mock.calls.map((c) => (c[0] as { scores: [number, number]; winnerId: number }));
    expect(calls[0]!.scores).toEqual([11, 7]);
    expect(calls[0]!.winnerId).toBe(match.playerOneId);  // p1 wins game 1
    expect(calls[1]!.scores).toEqual([9, 11]);
    expect(calls[1]!.winnerId).toBe(match.playerTwoId);  // p2 wins game 2
    expect(calls[2]!.scores).toEqual([11, 8]);
    expect(calls[2]!.winnerId).toBe(match.playerOneId);  // p1 wins game 3 (deciding)
  });

  it("on edit: clears downstream matches and deletes stale match records", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Edit Test", [1, 2]);

    const saved = stubs.saveTournaments.mock.calls[0]?.[0] as Tournament[];

    // First recording
    const svc2 = await TournamentService.create(
      { loadTournaments: vi.fn().mockResolvedValue(saved), saveTournaments: stubs.saveTournaments } as unknown as KvStorage,
      stubs.playerService,
      stubs.seasonsService,
      stubs.matchService,
    );
    const final = t.matches[0]!;
    await svc2.recordMatchResult(t.id, final.id, final.playerOneId!, [[11, 5]], "bo1");

    const afterFirst = (stubs.saveTournaments.mock.calls.at(-1)?.[0] as Tournament[]);
    const staleMatchRecordIds = afterFirst[0]!.matches[0]!.matchRecordIds;
    expect(Array.isArray(staleMatchRecordIds)).toBe(true);
    expect(staleMatchRecordIds?.length).toBe(1);

    // Second recording (edit) — different winner
    const svc3 = await TournamentService.create(
      { loadTournaments: vi.fn().mockResolvedValue(afterFirst), saveTournaments: stubs.saveTournaments } as unknown as KvStorage,
      stubs.playerService,
      stubs.seasonsService,
      stubs.matchService,
    );
    await svc3.recordMatchResult(t.id, final.id, final.playerTwoId!, [[5, 11]], "bo1");

    expect(stubs.deleteMatch).toHaveBeenCalledWith(staleMatchRecordIds![0]);
  });

  it("on edit of a Bo3: deletes all 3 stale match records", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Bo3 Edit", [1, 2]);
    const saved = stubs.saveTournaments.mock.calls[0]?.[0] as Tournament[];

    const svc2 = await TournamentService.create(
      { loadTournaments: vi.fn().mockResolvedValue(saved), saveTournaments: stubs.saveTournaments } as unknown as KvStorage,
      stubs.playerService,
      stubs.seasonsService,
      stubs.matchService,
    );
    const final = t.matches[0]!;
    // Record a full Bo3 (3 games played)
    await svc2.recordMatchResult(
      t.id, final.id, final.playerOneId!, [[11, 7], [9, 11], [11, 8]], "bo3",
    );

    const afterFirst = stubs.saveTournaments.mock.calls.at(-1)?.[0] as Tournament[];
    const staleIds = afterFirst[0]!.matches[0]!.matchRecordIds!;
    expect(staleIds).toHaveLength(3);

    // Re-record with different winner
    stubs.deleteMatch.mockClear();
    const svc3 = await TournamentService.create(
      { loadTournaments: vi.fn().mockResolvedValue(afterFirst), saveTournaments: stubs.saveTournaments } as unknown as KvStorage,
      stubs.playerService,
      stubs.seasonsService,
      stubs.matchService,
    );
    await svc3.recordMatchResult(
      t.id, final.id, final.playerTwoId!, [[9, 11], [11, 9], [9, 11]], "bo3",
    );

    // All 3 stale records must be deleted
    expect(stubs.deleteMatch).toHaveBeenCalledTimes(3);
    for (const id of staleIds) {
      expect(stubs.deleteMatch).toHaveBeenCalledWith(id);
    }
  });

  it("on edit: handles legacy matchRecordId (singular) from old data", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("Legacy Test", [1, 2]);
    const saved = stubs.saveTournaments.mock.calls[0]?.[0] as Tournament[];

    // Simulate old Redis data that has matchRecordId (singular) instead of matchRecordIds
    const legacyTournaments = saved.map((tournament) => ({
      ...tournament,
      matches: tournament.matches.map((m) =>
        m.round === 0 ? { ...m, winnerId: t.matches[0]!.playerOneId, matchRecordId: 42 } : m,
      ),
    }));

    const svc2 = await TournamentService.create(
      { loadTournaments: vi.fn().mockResolvedValue(legacyTournaments), saveTournaments: stubs.saveTournaments } as unknown as KvStorage,
      stubs.playerService,
      stubs.seasonsService,
      stubs.matchService,
    );
    const final = t.matches[0]!;
    await svc2.recordMatchResult(t.id, final.id, final.playerTwoId!, [[5, 11]], "bo1");

    expect(stubs.deleteMatch).toHaveBeenCalledWith(42);
  });
});

// ─── deleteTournament ─────────────────────────────────────────────────────────

describe("deleteTournament", () => {
  it("removes the tournament from storage", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);
    const t = await svc.createTournament("To Delete", [1, 2]);
    const saved = stubs.saveTournaments.mock.calls[0]?.[0] as Tournament[];

    const svc2 = await createService(stubs, saved);
    stubs.saveTournaments.mockClear();

    await svc2.deleteTournament(t.id);

    expect(stubs.saveTournaments).toHaveBeenCalledTimes(1);
    const remaining = stubs.saveTournaments.mock.calls[0]?.[0] as Tournament[];
    expect(remaining).toHaveLength(0);
  });

  it("throws NotFoundError for an unknown tournament id", async () => {
    const stubs = makeStubs([1, 2]);
    const svc = await createService(stubs);

    await expect(svc.deleteTournament("does-not-exist")).rejects.toThrow(/not found/i);
  });
});
