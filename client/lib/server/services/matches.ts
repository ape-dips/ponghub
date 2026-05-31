import "server-only";

import { BadRequestError, NotFoundError, ServerError } from "@/lib/server/errors";
import type { KvStorage } from "@/lib/server/storage";
import type { MatchPreview, MatchRecord, Player, PlayerMatchupStats, HeadToHeadStats } from "@/lib/types";
import type { PlayerStatsResult } from "@/lib/server/services/players";
import { coerceRecordedAt, validateMatchPayload } from "@/features/matches/application/matchPayload";

type PlayerServiceDep = {
  getPlayer: (id: number) => unknown;
  recalculateStats: (matches: MatchRecord[]) => PlayerStatsResult;
  applyStats: (result: PlayerStatsResult) => void;
  persistStats: (result: PlayerStatsResult) => Promise<void>;
  serializeForMatchPreview(playerId: number, matches: MatchRecord[]): Player & { currentSeason: PlayerMatchupStats; currentSeasonId: number | string };
  buildHeadToHead(playerOneId: number, playerTwoId: number, matches: MatchRecord[]): HeadToHeadStats;
  currentSeasonId(): number | string;
};

export class MatchService {
  matches: MatchRecord[];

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
    return this.matches.length ? Math.max(...this.matches.map((match) => match.id ?? 0)) + 1 : 1;
  }


  listMatches(): MatchRecord[] {
    const toTime = (isoValue: string): number => {
      const t = new Date(isoValue).getTime();
      return Number.isFinite(t) ? t : 0;
    };
    return [...this.matches].sort((a, b) => toTime(b.recorded_at) - toTime(a.recorded_at));
  }

  async recordMatch(payload: Record<string, unknown>): Promise<MatchRecord> {
    const { playerOneId, playerTwoId, winnerLookup, scores } = validateMatchPayload(
      payload,
      (id) => this.playerService.getPlayer(id),
    );

    this.matches = await this.storage.loadMatchesFresh();

    const match: MatchRecord = {
      id: this.nextMatchId(),
      recorded_at: new Date().toISOString(),
      players: [playerOneId, playerTwoId],
      winner: winnerLookup,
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

  async updateMatch(matchId: number, payload: Record<string, unknown>): Promise<MatchRecord> {
    const match = this.matches.find((item) => item.id === matchId);
    if (!match) {
      throw new NotFoundError("Match was not found");
    }

    const { playerOneId, playerTwoId, winnerLookup, scores } = validateMatchPayload(
      payload,
      (id) => this.playerService.getPlayer(id),
    );

    const previousState = {
      players: [...match.players],
      scores: [...match.scores],
      winner: match.winner,
      recorded_at: match.recorded_at,
    };

    match.players = [playerOneId, playerTwoId];
    match.scores = scores;
    match.winner = winnerLookup;
    match.recorded_at = coerceRecordedAt(payload, previousState.recorded_at);

    try {
      await this.persistMatches();
    } catch (error) {
      match.players = previousState.players as [number, number];
      match.scores = previousState.scores as [number, number];
      match.winner = previousState.winner;
      match.recorded_at = previousState.recorded_at;
      this.playerService.applyStats(this.playerService.recalculateStats(this.matches));
      throw error;
    }

    try {
      await this.playerService.persistStats(this.playerService.recalculateStats(this.matches));
    } catch (error) {
      match.players = previousState.players as [number, number];
      match.scores = previousState.scores as [number, number];
      match.winner = previousState.winner;
      match.recorded_at = previousState.recorded_at;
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

  getMatches(): MatchRecord[] {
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
