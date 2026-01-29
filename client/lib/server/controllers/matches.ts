import "server-only";

import type { MatchRecord } from "@/lib/types";
import type { MatchService } from "@/lib/server/services/matches";
import type { PlayerService } from "@/lib/server/services/players";
import { BadRequestError } from "@/lib/server/errors";

export class MatchController {
  constructor(private matchService: MatchService, private playerService: PlayerService) {}

  async recordMatch(payload: Record<string, unknown>): Promise<MatchRecord> {
    return this.matchService.recordMatch(payload);
  }

  async updateMatch(matchId: number, payload: Record<string, unknown>): Promise<MatchRecord> {
    return this.matchService.updateMatch(matchId, payload);
  }

  async deleteMatch(matchId: number): Promise<void> {
    await this.matchService.deleteMatch(matchId);
  }

  matchupPreview(playerOneId: number, playerTwoId: number) {
    if (playerOneId === playerTwoId) {
      throw new BadRequestError("Players must be different");
    }

    const matches = this.matchService.getMatches();
    const playerOnePayload = this.playerService.serializeForMatchPreview(playerOneId, matches);
    const playerTwoPayload = this.playerService.serializeForMatchPreview(playerTwoId, matches);
    const headToHead = this.playerService.buildHeadToHead(playerOneId, playerTwoId, matches);
    const seasonId = this.playerService.currentSeasonId();

    return {
      playerOne: playerOnePayload,
      playerTwo: playerTwoPayload,
      headToHead,
      seasonId,
    };
  }
}
