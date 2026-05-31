import "server-only";

import { BadRequestError, NotFoundError, ServerError } from "@/lib/server/errors";
import type { KvStorage } from "@/lib/server/storage";
import type { Match, MatchPreview, Player, PlayerMatchupStats, HeadToHeadStats } from "@/lib/types";
import type { PlayerStatsResult } from "@/lib/server/services/players";
import { coerceRecordedAt, validateMatchPayload } from "@/features/matches/application/matchPayload";

type PlayerServiceDep = {
  getPlayer: (id: number) => unknown;
  recalculateStats: (matches: Match[]) => PlayerStatsResult;
  applyStats: (result: PlayerStatsResult) => void;
  persistStats: (result: PlayerStatsResult) => Promise<void>;
  serializeForMatchPreview(playerId: number, matches: Match[]): Player & { currentSeason: PlayerMatchupStats; currentSeasonId: number | string };
  buildHeadToHead(playerOneId: number, playerTwoId: number, matches: Match[]): HeadToHeadStats;
  currentSeasonId(): number | string;
};

export class MatchService {
  matches: Match[];

  private constructor(private storage: KvStorage, private playerService: PlayerServiceDep) {
    this.matches = [];
  }

  static async create(
    storage: KvStorage,
    playerService: PlayerServiceDep,
  ): Promise<MatchService> {
    const service = new MatchService(storage, playerService);
    service.matches = await storage.loadMatches();
    return service;
  }

  private async persistMatches(): Promise<void> {
    try {
      await this.storage.saveMatches(this.matches);
    } catch (error) {
      throw new ServerError(`Failed to persist matches: ${String(error)}`);
    }
  }

  private nextMatchId(): number {
    return this.matches.length ? Math.max(...this.matches.map((match) => match.id)) + 1 : 1;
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

    this.matches = await this.storage.loadMatchesFresh();

    const match: Match = {
      id: this.nextMatchId(),
      recordedAt: new Date().toISOString(),
      playerIds: [playerOneId, playerTwoId],
      winnerId: winnerLookup,
      scores,
    };

    this.matches.push(match);

    try {
      await this.persistMatches();
    } catch (error) {
      this.matches.pop();
      throw error;
    }

    try {
      await this.playerService.persistStats(this.playerService.recalculateStats(this.matches));
    } catch (error) {
      this.matches.pop();
      try {
        await this.persistMatches();
      } catch {
        // ignore
      }
      this.playerService.applyStats(this.playerService.recalculateStats(this.matches));
      throw error;
    }

    return match;
  }

  async updateMatch(matchId: number, payload: Record<string, unknown>): Promise<Match> {
    const match = this.matches.find((item) => item.id === matchId);
    if (!match) {
      throw new NotFoundError("Match was not found");
    }

    const { playerOneId, playerTwoId, winnerLookup, scores } = validateMatchPayload(
      payload,
      (id) => this.playerService.getPlayer(id),
    );

    const previousState = {
      playerIds: [...match.playerIds] as [number, number],
      scores: [...match.scores] as [number, number],
      winnerId: match.winnerId,
      recordedAt: match.recordedAt,
    };

    match.playerIds = [playerOneId, playerTwoId];
    match.scores = scores;
    match.winnerId = winnerLookup;
    match.recordedAt = coerceRecordedAt(payload, previousState.recordedAt);

    try {
      await this.persistMatches();
    } catch (error) {
      match.playerIds = previousState.playerIds;
      match.scores = previousState.scores;
      match.winnerId = previousState.winnerId;
      match.recordedAt = previousState.recordedAt;
      this.playerService.applyStats(this.playerService.recalculateStats(this.matches));
      throw error;
    }

    try {
      await this.playerService.persistStats(this.playerService.recalculateStats(this.matches));
    } catch (error) {
      match.playerIds = previousState.playerIds;
      match.scores = previousState.scores;
      match.winnerId = previousState.winnerId;
      match.recordedAt = previousState.recordedAt;
      try {
        await this.persistMatches();
      } catch {
        // ignore
      }
      this.playerService.applyStats(this.playerService.recalculateStats(this.matches));
      throw error;
    }

    return match;
  }

  async deleteMatch(matchId: number): Promise<void> {
    const index = this.matches.findIndex((match) => match.id === matchId);
    if (index === -1) {
      throw new NotFoundError("Match was not found");
    }

    const [removedMatch] = this.matches.splice(index, 1);

    try {
      await this.persistMatches();
    } catch (error) {
      this.matches.splice(index, 0, removedMatch);
      throw error;
    }

    try {
      await this.playerService.persistStats(this.playerService.recalculateStats(this.matches));
    } catch (error) {
      this.matches.splice(index, 0, removedMatch);
      try {
        await this.persistMatches();
      } catch {
        // ignore
      }
      this.playerService.applyStats(this.playerService.recalculateStats(this.matches));
      throw error;
    }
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
