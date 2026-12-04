import "server-only";

import { BadRequestError, NotFoundError, ServerError } from "@/lib/server/errors";
import type { KvStorage } from "@/lib/server/storage";
import type { Match, MatchPreview, Player, PlayerMatchupStats, HeadToHeadStats } from "@/lib/types";
import { coerceRecordedAt, validateMatchPayload } from "@/features/matches/application/matchPayload";

type PlayerServiceDep = {
  getPlayer: (id: number) => unknown;
  recalculateAndPersistStats: (matches: Match[]) => Promise<void>;
  recalculateAndApplyStats: (matches: Match[]) => void;
  serializeForMatchPreview(playerId: number, matches: Match[]): Player & { currentSeason: PlayerMatchupStats; currentSeasonId: number | string };
  buildHeadToHead(playerOneId: number, playerTwoId: number, matches: Match[]): HeadToHeadStats;
  currentSeasonId(): number | string;
};

export class MatchService {
  matches: Match[];
  /** The highest id ever handed out, so deleting the newest match doesn't free its id (#139). */
  private lastMatchId = 0;

  private constructor(private storage: KvStorage, private playerService: PlayerServiceDep) {
    this.matches = [];
  }

  static async create(
    storage: KvStorage,
    playerService: PlayerServiceDep,
  ): Promise<MatchService> {
    const service = new MatchService(storage, playerService);
    [service.matches, service.lastMatchId] = await Promise.all([storage.loadMatches(), storage.loadLastMatchId()]);
    return service;
  }

  private async persistMatches(): Promise<void> {
    try {
      await this.storage.saveMatches(this.matches);
    } catch (error) {
      throw new ServerError(`Failed to persist matches: ${String(error)}`);
    }
  }

  private async persistWithRollback(snapshot: Match[]): Promise<void> {
    try {
      await this.persistMatches();
    } catch (error) {
      this.matches = [...snapshot];
      throw error;
    }

    try {
      await this.playerService.recalculateAndPersistStats(this.matches);
    } catch (error) {
      this.matches = [...snapshot];
      try {
        await this.persistMatches();
      } catch {
        // ignore
      }
      this.playerService.recalculateAndApplyStats(this.matches);
      throw error;
    }
  }

  // Tournaments keep their games' ids, so a reused id could point a
  // tournament at someone else's match. Data from before the counter
  // existed has none: the highest stored id covers it.
  private nextMatchId(): number {
    return Math.max(this.lastMatchId, ...this.matches.map((match) => match.id)) + 1;
  }


  listMatches(): Match[] {
    const toTime = (isoValue: string): number => {
      const t = new Date(isoValue).getTime();
      return Number.isFinite(t) ? t : 0;
    };
    return [...this.matches].sort((a, b) => toTime(b.recordedAt) - toTime(a.recordedAt));
  }

  async recordMatch(payload: Record<string, unknown>): Promise<Match> {
    const { playerOneId, playerTwoId, winnerLookup, scores } = validateMatchPayload(
      payload,
      (id) => this.playerService.getPlayer(id),
    );

    const match: Match = {
      id: this.nextMatchId(),
      recordedAt: coerceRecordedAt(payload),
      playerIds: [playerOneId, playerTwoId],
      winnerId: winnerLookup,
      scores,
    };

    // Claim the id before saving the match: if the save fails, the id is
    // only skipped, never handed out twice.
    await this.storage.saveLastMatchId(match.id);
    this.lastMatchId = match.id;

    const snapshot = [...this.matches];
    this.matches.push(match);

    await this.persistWithRollback(snapshot);

    return match;
  }

  async updateMatch(matchId: number, payload: Record<string, unknown>): Promise<Match> {
    const index = this.matches.findIndex((item) => item.id === matchId);
    if (index === -1) {
      throw new NotFoundError("Match was not found");
    }

    const match = this.matches[index];
    const { playerOneId, playerTwoId, winnerLookup, scores } = validateMatchPayload(
      payload,
      (id) => this.playerService.getPlayer(id),
    );

    const snapshot = [...this.matches];
    const updatedMatch: Match = {
      ...match,
      playerIds: [playerOneId, playerTwoId],
      scores,
      winnerId: winnerLookup,
      recordedAt: coerceRecordedAt(payload, match.recordedAt),
    };
    this.matches[index] = updatedMatch;

    await this.persistWithRollback(snapshot);

    return updatedMatch;
  }

  async deleteMatch(matchId: number): Promise<void> {
    const index = this.matches.findIndex((match) => match.id === matchId);
    if (index === -1) {
      throw new NotFoundError("Match was not found");
    }

    const snapshot = [...this.matches];
    this.matches.splice(index, 1);

    await this.persistWithRollback(snapshot);
  }

  getMatches(): Match[] {
    return this.matches;
  }

  matchupPreview(playerOneId: number, playerTwoId: number): MatchPreview {
    if (playerOneId === playerTwoId) {
      throw new BadRequestError("Players must be different");
    }

    const matches = this.getMatches();
    const playerOne = this.playerService.serializeForMatchPreview(playerOneId, matches);
    const playerTwo = this.playerService.serializeForMatchPreview(playerTwoId, matches);
    const headToHead = this.playerService.buildHeadToHead(playerOneId, playerTwoId, matches);
    const seasonId = this.playerService.currentSeasonId();

    return { playerOne, playerTwo, headToHead, seasonId };
  }
}
