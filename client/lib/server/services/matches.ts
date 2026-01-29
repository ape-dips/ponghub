import "server-only";

import { BadRequestError, NotFoundError, ServerError } from "@/lib/server/errors";
import type { KvStorage } from "@/lib/server/storage";
import type { MatchRecord } from "@/lib/types";
import { parseIso } from "@/lib/server/utils";

export class MatchService {
  matches: MatchRecord[];

  private constructor(private storage: KvStorage, private playerService: { getPlayer: (id: number) => unknown; ensureProfiles: (matches: MatchRecord[], persist: boolean) => Promise<void> }) {
    this.matches = [];
  }

  static async create(
    storage: KvStorage,
    playerService: { getPlayer: (id: number) => unknown; ensureProfiles: (matches: MatchRecord[], persist: boolean) => Promise<void> },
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

  private validateMatchPayload(payload: Record<string, unknown>) {
    const playerOneId = Number(payload.playerOneId);
    const playerTwoId = Number(payload.playerTwoId);
    const scores = payload.scores;

    if (!Number.isInteger(playerOneId) || !Number.isInteger(playerTwoId)) {
      throw new BadRequestError("playerOneId and playerTwoId must be provided as integers");
    }

    if (playerOneId === playerTwoId) {
      throw new BadRequestError("playerOneId and playerTwoId must be different");
    }

    const winnerLookup = Number(payload.winnerId);
    if (!Number.isInteger(winnerLookup)) {
      throw new BadRequestError("winnerId must be provided as an integer");
    }

    if (winnerLookup !== playerOneId && winnerLookup !== playerTwoId) {
      throw new BadRequestError("winnerId must belong to one of the players");
    }

    if (!Array.isArray(scores) || scores.length !== 2 || scores.some((value) => !Number.isInteger(Number(value)))) {
      throw new BadRequestError("scores must be provided as a list of exactly two integers");
    }

    const parsedScores = scores.map((value) => Number(value)) as [number, number];

    if (parsedScores.some((value) => value < 0)) {
      throw new BadRequestError("scores cannot be negative");
    }

    if (parsedScores[0] === parsedScores[1]) {
      throw new BadRequestError("Matches cannot end in a tie");
    }

    if (!this.playerService.getPlayer(playerOneId) || !this.playerService.getPlayer(playerTwoId)) {
      throw new NotFoundError("One or both players were not found");
    }

    const winnerIndex = winnerLookup === playerOneId ? 0 : 1;
    if (parsedScores[winnerIndex] <= parsedScores[1 - winnerIndex]) {
      throw new BadRequestError("Winner must have the higher score");
    }

    if (Math.max(parsedScores[0], parsedScores[1]) < 11) {
      throw new BadRequestError("Matches go to at least 11 points in table tennis");
    }

    if (Math.abs(parsedScores[0] - parsedScores[1]) < 2) {
      throw new BadRequestError("Matches must be won by at least two points");
    }

    return {
      playerOneId,
      playerTwoId,
      winnerLookup,
      scores: parsedScores as [number, number],
    };
  }

  private coercePlayedAt(payload: Record<string, unknown>, existing?: string | null): string {
    if (!("playedAt" in payload) && !("played_at" in payload)) {
      return existing ?? new Date().toISOString();
    }

    const playedAtValue = (payload.playedAt ?? payload.played_at) as unknown;
    if (typeof playedAtValue !== "string") {
      throw new BadRequestError("playedAt must be an ISO 8601 string when provided");
    }

    try {
      parseIso(playedAtValue);
    } catch (error) {
      throw new BadRequestError(`Invalid playedAt timestamp: ${String(error)}`);
    }

    return playedAtValue;
  }

  listMatches(): MatchRecord[] {
    return [...this.matches].sort(
      (a, b) => parseIso(b.played_at).getTime() - parseIso(a.played_at).getTime(),
    );
  }

  async recordMatch(payload: Record<string, unknown>): Promise<MatchRecord> {
    const { playerOneId, playerTwoId, winnerLookup, scores } = this.validateMatchPayload(payload);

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
      await this.playerService.ensureProfiles(this.matches, true);
    } catch (error) {
      this.matches.pop();
      try {
        await this.persistMatches();
      } catch {
        // ignore
      }
      await this.playerService.ensureProfiles(this.matches, false);
      throw error;
    }

    return match;
  }

  async updateMatch(matchId: number, payload: Record<string, unknown>): Promise<MatchRecord> {
    const match = this.matches.find((item) => item.id === matchId);
    if (!match) {
      throw new NotFoundError("Match was not found");
    }

    const { playerOneId, playerTwoId, winnerLookup, scores } = this.validateMatchPayload(payload);

    const previousState = {
      players: [...match.players],
      scores: [...match.scores],
      winner: match.winner,
      played_at: match.played_at,
    };

    match.players = [playerOneId, playerTwoId];
    match.scores = scores;
    match.winner = winnerLookup;
    match.played_at = this.coercePlayedAt(payload, previousState.played_at);

    try {
      await this.persistMatches();
    } catch (error) {
      match.players = previousState.players as [number, number];
      match.scores = previousState.scores as [number, number];
      match.winner = previousState.winner;
      match.played_at = previousState.played_at;
      await this.playerService.ensureProfiles(this.matches, false);
      throw error;
    }

    try {
      await this.playerService.ensureProfiles(this.matches, true);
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
      await this.playerService.ensureProfiles(this.matches, false);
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
      await this.playerService.ensureProfiles(this.matches, true);
    } catch (error) {
      this.matches.splice(index, 0, removedMatch);
      try {
        await this.persistMatches();
      } catch {
        // ignore
      }
      await this.playerService.ensureProfiles(this.matches, false);
      throw error;
    }
  }

  getMatches(): MatchRecord[] {
    return this.matches;
  }
}
