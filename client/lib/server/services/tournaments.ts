import "server-only";

import { BadRequestError, NotFoundError } from "@/lib/server/errors";
import type { KvStorage } from "@/lib/server/storage";
import type { Tournament, TournamentFormat } from "@/lib/types";
import type { MatchService } from "@/lib/server/services/matches";
import type { PlayerService } from "@/lib/server/services/players";
import type { SeasonsService } from "@/lib/server/services/seasons";
import { buildTournament, parseFormats, validateEntry, type TournamentOptions } from "@/lib/server/services/tournamentsCreate";
import { normalizeTournaments } from "@/lib/server/services/tournamentsLegacy";
import { groupQualifiers, isGroupMatch, isGroupStageComplete } from "@/lib/tournamentGroups";
import { advanceWinner, buildKnockout, clearDownstream, groupKnockoutOrder, isKnockoutMatch, knockoutStarted } from "@/lib/tournamentKnockout";
import { bestOf, decideSeries, isFinal, requiredFormat } from "@/lib/tournamentSeries";

export class TournamentService {
  private constructor(
    private storage: KvStorage,
    private playerService: PlayerService,
    private seasonsService: SeasonsService,
    private matchService: MatchService,
    private tournaments: Tournament[],
  ) {}

  static async create(
    storage: KvStorage,
    playerService: PlayerService,
    seasonsService: SeasonsService,
    matchService: MatchService,
  ): Promise<TournamentService> {
    const tournaments = normalizeTournaments(await storage.loadTournaments());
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

  async createTournament(name: string, participantIds: number[], options: TournamentOptions = {}): Promise<Tournament> {
    const trimmedName = validateEntry(name, participantIds, (id) => Boolean(this.playerService.getPlayer(id)));

    // Seed by current season ELO, highest first.
    const activeSeasonId = String(this.seasonsService.getActiveSeason().id ?? 1);
    const elo = (id: number) => this.playerService.getPlayer(id)?.seasons?.[activeSeasonId]?.finalElo ?? 0;
    const seeded = [...participantIds].sort((a, b) => elo(b) - elo(a));

    const tournament = buildTournament(trimmedName, seeded, options);
    this.tournaments.push(tournament);
    await this.storage.saveTournaments(this.tournaments);
    return tournament;
  }

  /**
   * Records (or corrects) a series. Every game that counted becomes a rated
   * season match. A group result can be corrected until the knockout starts; a
   * knockout result any time, which clears later rounds only if the winner
   * changed.
   */
  async recordMatchResult(
    tournamentId: string,
    matchId: string,
    winnerId: number,
    scores: [number, number][],
    format: TournamentFormat,
  ): Promise<Tournament> {
    const tournament = this.getTournament(tournamentId);
    const match = tournament.matches.find((m) => m.id === matchId);
    if (!match) {
      throw new NotFoundError("Match not found");
    }
    const { playerOneId, playerTwoId } = match;
    if (match.isBye) {
      throw new BadRequestError("Cannot record result for a bye");
    }
    if (playerOneId === null || playerTwoId === null) {
      throw new BadRequestError("Both players must be determined before recording a result");
    }
    if (winnerId !== playerOneId && winnerId !== playerTwoId) {
      throw new BadRequestError("Winner must be one of the two players");
    }
    const required = requiredFormat(tournament, match);
    if (required && format !== required) {
      const stage = isGroupMatch(match) ? "group matches" : isFinal(tournament, match) ? "the final" : "knockout matches";
      throw new BadRequestError(`This tournament plays ${stage} as best of ${bestOf(required)}`);
    }
    const series = decideSeries(scores, format);
    if ("error" in series) throw new BadRequestError(series.error);
    if ((series.winner === "one" ? playerOneId : playerTwoId) !== winnerId) {
      throw new BadRequestError("The winner must be the player who won the series");
    }
    if (isKnockoutMatch(match) && tournament.stage === "group") {
      throw new BadRequestError("The knockout starts once every group match is played");
    }
    if (isGroupMatch(match) && knockoutStarted(tournament)) {
      throw new BadRequestError("The knockout has started, so group results can't be changed");
    }

    const stale = [...(match.matchRecordIds ?? [])];
    if (isKnockoutMatch(match) && match.winnerId !== undefined && match.winnerId !== winnerId) {
      stale.push(...clearDownstream(tournament, match));
    }
    for (const id of stale) {
      await this.matchService.deleteMatch(id).catch(() => undefined); // already gone is fine
    }

    const recordedIds: number[] = [];
    for (const [one, two] of series.games) {
      const game = await this.matchService.recordMatch({
        playerOneId,
        playerTwoId,
        winnerId: one > two ? playerOneId : playerTwoId,
        scores: [one, two],
      });
      recordedIds.push(game.id);
    }
    Object.assign(match, { winnerId, scores: series.games, format, matchRecordIds: recordedIds });

    if (isGroupMatch(match)) this.updateGroupStage(tournament);
    else advanceWinner(tournament, match);

    await this.storage.saveTournaments(this.tournaments);
    return tournament;
  }

  /** Sets the series lengths for the matches still to play (null: any length). Results already in keep theirs. */
  async setFormats(tournamentId: string, value: unknown): Promise<Tournament> {
    const tournament = this.getTournament(tournamentId);
    if (tournament.status === "completed") {
      throw new BadRequestError("The tournament is finished, so its series lengths can't change");
    }
    const formats = parseFormats(value, tournament.kind ?? "knockout");
    if (formats) tournament.formats = formats;
    else delete tournament.formats;
    await this.storage.saveTournaments(this.tournaments);
    return tournament;
  }

  /**
   * (Re)places the qualifiers of every finished group in the knockout; a group
   * still playing leaves its slots empty. The knockout opens once all are done.
   */
  private updateGroupStage(tournament: Tournament): void {
    tournament.stage = isGroupStageComplete(tournament) ? "knockout" : "group";
    const groupCount = tournament.groups?.length ?? 0;
    const advance = tournament.advancePerGroup ?? 2;
    const knockout = buildKnockout(groupQualifiers(tournament), groupKnockoutOrder(groupCount, advance));
    tournament.matches = [...tournament.matches.filter(isGroupMatch), ...knockout];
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
