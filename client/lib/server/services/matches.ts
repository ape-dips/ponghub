import "server-only";

import { NotFoundError, ServerError } from "@/lib/server/errors";
import type { KvStorage } from "@/lib/server/storage";
import type { MatchRecord } from "@/lib/types";
import type { PlayerStatsResult } from "@/lib/server/services/players";
import { parseIso } from "@/lib/server/utils";
import { coercePlayedAt, validateMatchPayload } from "@/lib/server/services/matchServiceUtils";

type PlayerServiceDep = {
  getPlayer: (id: number) => unknown;
  recalculateStats: (matches: MatchRecord[]) => PlayerStatsResult;
  applyStats: (result: PlayerStatsResult) => void;
  persistStats: (result: PlayerStatsResult) => Promise<void>;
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
    return [...this.matches].sort(
      (a, b) => parseIso(b.played_at).getTime() - parseIso(a.played_at).getTime(),
    );
  }

  async recordMatch(payload: Record<string, unknown>): Promise<MatchRecord> {
    const { playerOneId, playerTwoId, winnerLookup, scores } = validateMatchPayload(
      payload,
      (id) => this.playerService.getPlayer(id),
    );

    this.matches = await this.storage.loadMatchesFresh();

    const match: MatchRecord = {
      id: this.nextMatchId(),
      played_at: new Date().toISOString(),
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
      played_at: match.played_at,
    };

    match.players = [playerOneId, playerTwoId];
    match.scores = scores;
    match.winner = winnerLookup;
    match.played_at = coercePlayedAt(payload, previousState.played_at);

    try {
      await this.persistMatches();
    } catch (error) {
      match.players = previousState.players as [number, number];
      match.scores = previousState.scores as [number, number];
      match.winner = previousState.winner;
      match.played_at = previousState.played_at;
      this.playerService.applyStats(this.playerService.recalculateStats(this.matches));
      throw error;
    }

    try {
      await this.playerService.persistStats(this.playerService.recalculateStats(this.matches));
    } catch (error) {
      match.players = previousState.players as [number, number];
      match.scores = previousState.scores as [number, number];
      match.winner = previousState.winner;
      match.played_at = previousState.played_at;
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
}
