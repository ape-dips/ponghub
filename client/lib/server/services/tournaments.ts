import "server-only";

import { randomUUID } from "node:crypto";
import { BadRequestError, NotFoundError } from "@/lib/server/errors";
import type { KvStorage } from "@/lib/server/storage";
import type { Tournament, TournamentFormat, TournamentMatch } from "@/lib/types";
import type { MatchService } from "@/lib/server/services/matches";
import type { PlayerService } from "@/lib/server/services/players";
import type { SeasonsService } from "@/lib/server/services/seasons";

function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** Returns the seed ordering for a bracket of size `n` (n must be a power of 2).
 *  e.g. seedOrder(8) = [1, 8, 4, 5, 2, 7, 3, 6]
 *  Seeds are paired: (order[0] vs order[1]), (order[2] vs order[3]), etc.
 */
function seedOrder(n: number): number[] {
  if (n === 1) return [1];
  const prev = seedOrder(n / 2);
  const result: number[] = [];
  for (const seed of prev) {
    result.push(seed, n + 1 - seed);
  }
  return result;
}

function generateBracket(participantIds: number[]): TournamentMatch[] {
  const N = participantIds.length;
  const P = nextPowerOfTwo(N);
  const numRounds = Math.log2(P);
  const order = seedOrder(P);

  const matches: TournamentMatch[] = [];

  // Round 0: pair seeds according to standard bracket ordering
  const round0MatchCount = P / 2;
  for (let i = 0; i < round0MatchCount; i++) {
    const seed1 = order[i * 2]; // 1-indexed
    const seed2 = order[i * 2 + 1]; // 1-indexed

    // participantIds is sorted best ELO first (index 0 = seed 1)
    const p1Id = participantIds[seed1 - 1] ?? null;
    const p2Id = seed2 <= N ? (participantIds[seed2 - 1] ?? null) : null;
    const isBye = p2Id === null;

    matches.push({
      id: `r0m${i}`,
      round: 0,
      position: i,
      playerOneId: p1Id,
      playerTwoId: p2Id,
      winnerId: isBye ? (p1Id ?? undefined) : undefined,
      scores: isBye ? [[0, 0]] : undefined,
      isBye,
    });
  }

  // Subsequent rounds: pre-populate winners from byes
  let prevRoundCount = round0MatchCount;
  for (let r = 1; r < numRounds; r++) {
    const thisRoundCount = prevRoundCount / 2;

    for (let i = 0; i < thisRoundCount; i++) {
      const feed1 = matches.find((m) => m.round === r - 1 && m.position === i * 2);
      const feed2 = matches.find((m) => m.round === r - 1 && m.position === i * 2 + 1);

      const p1: number | null =
        feed1 && feed1.winnerId !== undefined ? feed1.winnerId : null;
      const p2: number | null =
        feed2 && feed2.winnerId !== undefined ? feed2.winnerId : null;

      matches.push({
        id: `r${r}m${i}`,
        round: r,
        position: i,
        playerOneId: p1,
        playerTwoId: p2,
        isBye: false,
      });
    }

    prevRoundCount = thisRoundCount;
  }

  return matches;
}

export class TournamentService {
  private tournaments: Tournament[];

  private constructor(
    private storage: KvStorage,
    private playerService: PlayerService,
    private seasonsService: SeasonsService,
    private matchService: MatchService,
    tournaments: Tournament[],
  ) {
    this.tournaments = tournaments;
  }

  static async create(
    storage: KvStorage,
    playerService: PlayerService,
    seasonsService: SeasonsService,
    matchService: MatchService,
  ): Promise<TournamentService> {
    const tournaments = await storage.loadTournaments();
    return new TournamentService(storage, playerService, seasonsService, matchService, tournaments);
  }

  listTournaments(): Tournament[] {
    return [...this.tournaments].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  getTournament(id: string): Tournament {
    const tournament = this.tournaments.find((t) => t.id === id);
    if (!tournament) {
      throw new NotFoundError("Tournament not found");
    }
    return tournament;
  }

  async createTournament(name: string, participantIds: number[]): Promise<Tournament> {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new BadRequestError("Tournament name is required");
    }
    if (participantIds.length < 2) {
      throw new BadRequestError("At least 2 participants are required");
    }
    if (participantIds.length > 64) {
      throw new BadRequestError("Maximum 64 participants allowed");
    }
    if (new Set(participantIds).size !== participantIds.length) {
      throw new BadRequestError("Duplicate participant IDs are not allowed");
    }

    // Validate all participants exist
    for (const id of participantIds) {
      if (!this.playerService.getPlayer(id)) {
        throw new BadRequestError(`Player ${id} not found`);
      }
    }

    // Sort participants by current season ELO (descending) for seeding
    const activeSeasonId = String(this.seasonsService.getActiveSeason().id ?? 1);
    const sorted = [...participantIds].sort((a, b) => {
      const playerA = this.playerService.getPlayer(a);
      const playerB = this.playerService.getPlayer(b);
      const eloA = playerA?.seasons?.[activeSeasonId]?.finalElo ?? 0;
      const eloB = playerB?.seasons?.[activeSeasonId]?.finalElo ?? 0;
      return (eloB ?? 0) - (eloA ?? 0);
    });

    const matches = generateBracket(sorted);

    const tournament: Tournament = {
      id: randomUUID(),
      name: trimmedName,
      createdAt: new Date().toISOString(),
      status: "active",
      participantIds: sorted,
      matches,
    };

    this.tournaments.push(tournament);
    await this.storage.saveTournaments(this.tournaments);
    return tournament;
  }

  async recordMatchResult(
    tournamentId: string,
    matchId: string,
    winnerId: number,
    scores: [number, number][],
    format: TournamentFormat,
  ): Promise<Tournament> {
    const tournaments = await this.storage.loadTournaments();
    const tournament = tournaments.find((t) => t.id === tournamentId);
    if (!tournament) {
      throw new NotFoundError("Tournament not found");
    }

    const match = tournament.matches.find((m) => m.id === matchId);
    if (!match) {
      throw new NotFoundError("Match not found");
    }
    if (match.isBye) {
      throw new BadRequestError("Cannot record result for a bye");
    }
    if (match.playerOneId === null || match.playerTwoId === null) {
      throw new BadRequestError("Both players must be determined before recording a result");
    }
    if (winnerId !== match.playerOneId && winnerId !== match.playerTwoId) {
      throw new BadRequestError("Winner must be one of the two players");
    }

    // If editing an existing result: clear downstream and delete stale match records
    if (match.winnerId !== undefined) {
      const staleRecordIds: number[] = [];
      // Support both new array format and legacy single-id from older data
      const legacyId = (match as Record<string, unknown>).matchRecordId as number | undefined;
      if (match.matchRecordIds?.length) {
        staleRecordIds.push(...match.matchRecordIds);
      } else if (legacyId !== undefined) {
        staleRecordIds.push(legacyId);
      }
      this.collectAndClearDownstream(tournament, match, staleRecordIds);
      match.winnerId = undefined;
      match.scores = undefined;
      match.matchRecordIds = undefined;
      delete (match as Record<string, unknown>).matchRecordId;

      for (const id of staleRecordIds) {
        try {
          await this.matchService.deleteMatch(id);
        } catch {
          // ignore if already gone
        }
      }
    }

    // Record one match entry per game played (stopping once the series is decided)
    const bestOf = format === "bo5" ? 5 : format === "bo3" ? 3 : 1;
    const winsNeeded = Math.ceil(bestOf / 2);
    let p1Wins = 0;
    let p2Wins = 0;
    const recordedIds: number[] = [];
    for (const [p1Score, p2Score] of scores) {
      if (p1Score === p2Score) continue;
      const gameWinnerId = p1Score > p2Score ? match.playerOneId : match.playerTwoId;
      if (p1Score > p2Score) p1Wins++;
      else p2Wins++;
      const gameRecord = await this.matchService.recordMatch({
        playerOneId: match.playerOneId,
        playerTwoId: match.playerTwoId,
        winnerId: gameWinnerId,
        scores: [p1Score, p2Score] as [number, number],
      });
      recordedIds.push(gameRecord.id);
      if (p1Wins >= winsNeeded || p2Wins >= winsNeeded) break;
    }

    // Update tournament match
    match.winnerId = winnerId;
    match.scores = scores;
    match.format = format;
    match.matchRecordIds = recordedIds;

    // Advance winner to next round
    const nextMatch = tournament.matches.find(
      (m) => m.round === match.round + 1 && m.position === Math.floor(match.position / 2),
    );

    if (nextMatch) {
      if (match.position % 2 === 0) {
        nextMatch.playerOneId = winnerId;
      } else {
        nextMatch.playerTwoId = winnerId;
      }
    } else {
      // This was the final
      tournament.status = "completed";
      tournament.winnerId = winnerId;
    }

    this.tournaments = tournaments;
    await this.storage.saveTournaments(tournaments);
    return tournament;
  }

  private collectAndClearDownstream(
    tournament: Tournament,
    match: TournamentMatch,
    matchRecordIds: number[],
  ): void {
    const nextMatch = tournament.matches.find(
      (m) => m.round === match.round + 1 && m.position === Math.floor(match.position / 2),
    );

    if (!nextMatch) {
      // This match was the final — un-complete the tournament
      tournament.status = "active";
      tournament.winnerId = undefined;
      return;
    }

    // Clear the slot the old winner occupied
    if (match.position % 2 === 0) {
      nextMatch.playerOneId = null;
    } else {
      nextMatch.playerTwoId = null;
    }

    // If next match had a result, cascade further before clearing it
    if (nextMatch.winnerId !== undefined) {
      const legacyId = (nextMatch as Record<string, unknown>).matchRecordId as number | undefined;
      if (nextMatch.matchRecordIds?.length) {
        matchRecordIds.push(...nextMatch.matchRecordIds);
      } else if (legacyId !== undefined) {
        matchRecordIds.push(legacyId);
      }
      this.collectAndClearDownstream(tournament, nextMatch, matchRecordIds);
      nextMatch.winnerId = undefined;
      nextMatch.scores = undefined;
      nextMatch.matchRecordIds = undefined;
      delete (nextMatch as Record<string, unknown>).matchRecordId;
    }
  }

  async deleteTournament(id: string): Promise<void> {
    const index = this.tournaments.findIndex((t) => t.id === id);
    if (index === -1) {
      throw new NotFoundError("Tournament not found");
    }
    this.tournaments.splice(index, 1);
    await this.storage.saveTournaments(this.tournaments);
  }
}
