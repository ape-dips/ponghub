import "server-only";

import type { SeasonsService } from "@/lib/server/services/seasons";
import type { KvStorage } from "@/lib/server/storage";
import type { PlayerRecord, RawSeasonStats } from "@/lib/server/types";
import type { MatchRecord, Player, PlayerMatchup, PlayerMatchupStats } from "@/lib/types";
import { ConflictError, NotFoundError } from "@/lib/server/errors";
import { calculateEloRatings } from "@/lib/elo";
import {
  defaultStats,
  type MatchupSnapshot,
  normalizeEloSnapshot,
  normalizeMatchups,
  serializeMatchups,
} from "@/features/players/domain/playerRecordUtils";

export type PlayerStatEntry = {
  seasonId: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  matchups: Record<string, MatchupSnapshot>;
  finalElo: number | null;
};

export type PlayerStatsResult = Map<number, PlayerStatEntry>;

export class PlayerService {
  players: PlayerRecord[];

  private constructor(
    private storage: KvStorage,
    private seasonsService: SeasonsService,
    players: PlayerRecord[],
    private readonly getMatchRecords: () => MatchRecord[],
  ) {
    this.players = players;
  }

  static async create(
    storage: KvStorage,
    seasonsService: SeasonsService,
    getMatchRecords: () => MatchRecord[],
  ): Promise<PlayerService> {
    const service = new PlayerService(storage, seasonsService, [], getMatchRecords);
    service.players = await service.loadPlayers();
    return service;
  }

  private async loadPlayers(): Promise<PlayerRecord[]> {
    const players: PlayerRecord[] = [];
    const records = await this.storage.loadPlayers();
    let changed = false;
    for (const record of records) {
      const normalized = this.normalizePlayerRecord(record as PlayerRecord);
      if (JSON.stringify(normalized) !== JSON.stringify(record)) {
        changed = true;
      }
      players.push(normalized);
    }
    if (changed) {
      await this.savePlayers(players);
    }
    return players;
  }

  private async savePlayers(players: PlayerRecord[] = this.players): Promise<void> {
    await this.storage.savePlayers(players);
  }


  private normalizePlayerRecord(player: PlayerRecord): PlayerRecord {
    const normalized: PlayerRecord = { ...player };

    if (typeof normalized.tournamentWinner !== "boolean") {
      normalized.tournamentWinner = false;
    }

    for (const field of ["title", "achievements", "achievement_unlocked"]) {
      if (field in normalized) {
        delete (normalized as Record<string, unknown>)[field];
      }
    }

    const currentSeasonId = String(this.seasonsService.getActiveSeason().id ?? 1);
    const seasonsRaw = typeof normalized.seasons === "object" && normalized.seasons ? normalized.seasons : {};
    const normalizedSeasons: Record<string, RawSeasonStats> = {};

    for (const [key, value] of Object.entries(seasonsRaw)) {
      if (!value || typeof value !== "object") {
        continue;
      }
      normalizedSeasons[String(key)] = { ...(value as RawSeasonStats) };
    }

    const rawStats = (normalized as Record<string, unknown>).season_1 ?? (normalized as Record<string, unknown>).stats;
    const statsObject = rawStats && typeof rawStats === "object" ? (rawStats as Record<string, unknown>) : null;

    const matchups = statsObject ? normalizeMatchups(statsObject.matchups) : {};
    const finalElo = statsObject ? normalizeEloSnapshot(statsObject.finalElo) : null;
    const bestElo = statsObject ? normalizeEloSnapshot(statsObject.bestElo) : null;
    const worstElo = statsObject ? normalizeEloSnapshot(statsObject.worstElo) : null;

    if (statsObject) {
      const matchesPlayed = Math.trunc(Number(statsObject.matchesPlayed ?? 0) || 0);
      const wins = Math.trunc(Number(statsObject.wins ?? 0) || 0);
      const losses = Math.trunc(Number(statsObject.losses ?? 0) || 0);
      normalizedSeasons[currentSeasonId] = {
        matchesPlayed: Math.max(matchesPlayed, 0),
        wins: Math.max(wins, 0),
        losses: Math.max(losses, 0),
        finalElo,
        bestElo,
        worstElo,
        matchups,
      };
    } else if (!normalizedSeasons[currentSeasonId]) {
      normalizedSeasons[currentSeasonId] = defaultStats();
    }

    delete (normalized as Record<string, unknown>).stats;
    delete (normalized as Record<string, unknown>).season_1;

    normalized.seasons = normalizedSeasons;
    return normalized;
  }


  private serializePlayer(player: PlayerRecord): Player {
    const seasons = player.seasons ?? {};
    const serializedSeasons: Player["seasons"] = {};

    for (const [seasonId, stats] of Object.entries(seasons)) {
      if (!stats || typeof stats !== "object") {
        continue;
      }

      const wins = Math.trunc(Number(stats.wins ?? 0) || 0);
      const losses = Math.trunc(Number(stats.losses ?? 0) || 0);
      const matchesPlayed = wins + losses;
      const winRate = matchesPlayed ? wins / matchesPlayed : 0;
      const finalElo = normalizeEloSnapshot(stats.finalElo ?? null);
      const bestElo = normalizeEloSnapshot(stats.bestElo ?? null);
      const worstElo = normalizeEloSnapshot(stats.worstElo ?? null);

      serializedSeasons[String(seasonId)] = {
        matchesPlayed,
        wins,
        losses,
        winRate: Number.isFinite(winRate) ? Number(winRate.toFixed(4)) : 0,
        finalElo,
        bestElo,
        worstElo,
        matchups: serializeMatchups(stats.matchups, (opponentId) => this.getPlayer(opponentId)?.name),
      };
    }

    return {
      id: player.id,
      name: player.name,
      seasons: serializedSeasons,
    };
  }

  listPlayers(): Player[] {
    return this.players.map((player) => this.serializePlayer(player));
  }

  getPlayer(playerId: number): PlayerRecord | undefined {
    return this.players.find((player) => player.id === playerId);
  }

  getPlayerMatchups(playerId: number, matches: MatchRecord[]): PlayerMatchup[] {
    if (!this.getPlayer(playerId)) {
      throw new NotFoundError("Player not found");
    }

    const snapshot = this.deriveStatsSnapshot(playerId, matches);
    return serializeMatchups(snapshot.matchups, (opponentId) => this.getPlayer(opponentId)?.name);
  }

  async createPlayer(name: string): Promise<Player> {
    const trimmed = name.trim();
    if (this.players.some((player) => player.name.toLowerCase() === trimmed.toLowerCase())) {
      throw new ConflictError("A player with that name already exists");
    }

    const currentSeasonId = String(this.seasonsService.getActiveSeason().id ?? 1);

    const player: PlayerRecord = {
      id: this.nextPlayerId(),
      name: trimmed,
      seasons: { [currentSeasonId]: defaultStats() },
    };

    this.players.push(player);
    await this.savePlayers();
    await this.recalculateAndPersistStats(this.getMatchRecords());
    return this.serializePlayer(player);
  }

  async updatePlayer(playerId: number, name: string): Promise<Player> {
    const player = this.getPlayer(playerId);
    if (!player) {
      throw new NotFoundError("Player not found");
    }

    const trimmed = name.trim();
    if (
      this.players.some(
        (other) => other.id !== playerId && other.name.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      throw new ConflictError("A player with that name already exists");
    }

    player.name = trimmed;
    await this.savePlayers();
    await this.recalculateAndPersistStats(this.getMatchRecords());
    return this.serializePlayer(player);
  }

  async deletePlayer(playerId: number): Promise<void> {
    const index = this.players.findIndex((player) => player.id === playerId);
    if (index === -1) {
      throw new NotFoundError("Player not found");
    }

    const matches = this.getMatchRecords();
    if (matches.some((match) => match.players.includes(playerId))) {
      throw new ConflictError("Cannot delete a player that has recorded matches");
    }

    this.players.splice(index, 1);
    await this.savePlayers();
    await this.recalculateAndPersistStats(matches);
  }

  private nextPlayerId(): number {
    return this.players.length ? Math.max(...this.players.map((player) => player.id)) + 1 : 1;
  }

  currentSeasonId(): number | string {
    const seasonId = String(this.seasonsService.getActiveSeason().id ?? 1);
    return Number.isFinite(Number(seasonId)) ? Number(seasonId) : seasonId;
  }

  private scoresByPlayer(match: MatchRecord): Record<number, number> {
    const mapping: Record<number, number> = {};
    const players = match.players ?? [];
    const scores = match.scores ?? [];
    players.forEach((playerId, index) => {
      mapping[playerId] = Number(scores[index] ?? 0) || 0;
    });
    return mapping;
  }

  private buildPlayerStats(playerId: number, matches: MatchRecord[]): PlayerMatchupStats {
    const playerMatches = matches.filter((match) => match.players?.includes(playerId));
    const wins = playerMatches.filter((match) => match.winner === playerId).length;
    const losses = playerMatches.length - wins;

    let lastGame: PlayerMatchupStats["lastGame"] = null;
    if (playerMatches.length > 0) {
      const mostRecent = [...playerMatches].sort((a, b) =>
        (a.recorded_at ?? "").localeCompare(b.recorded_at ?? ""),
      )[playerMatches.length - 1];
      const opponentId = mostRecent.players?.find((id) => id !== playerId);
      const opponent = opponentId ? this.getPlayer(opponentId) : undefined;
      const scores = this.scoresByPlayer(mostRecent);

      lastGame = {
        matchId: mostRecent.id,
        playedAt: mostRecent.recorded_at,
        opponent: opponent ? this.serializePlayer(opponent) : null,
        didWin: mostRecent.winner === playerId,
        playerScore: scores[playerId] ?? null,
        opponentScore: opponentId ? scores[opponentId] ?? null : null,
      };
    }

    return { wins, losses, lastGame };
  }

  buildHeadToHead(
    playerOneId: number,
    playerTwoId: number,
    matches: MatchRecord[],
  ) {
    const meetings = matches.filter((match) => {
      const set = new Set(match.players ?? []);
      return set.size === 2 && set.has(playerOneId) && set.has(playerTwoId);
    });

    const playerOneWins = meetings.filter((match) => match.winner === playerOneId).length;
    const playerTwoWins = meetings.filter((match) => match.winner === playerTwoId).length;

    let lastGame: { matchId: number; playedAt: string; winnerId: number; winnerName: string; scores: [number, number] } | null = null;
    if (meetings.length > 0) {
      const mostRecent = [...meetings].sort((a, b) =>
        (a.recorded_at ?? "").localeCompare(b.recorded_at ?? ""),
      )[meetings.length - 1];
      const scores = this.scoresByPlayer(mostRecent);
      const winnerId = mostRecent.winner;
      const winnerRecord = this.getPlayer(winnerId);

      lastGame = {
        matchId: mostRecent.id,
        playedAt: mostRecent.recorded_at,
        winnerId,
        winnerName: winnerRecord?.name ?? "Unknown",
        scores: [scores[playerOneId] ?? 0, scores[playerTwoId] ?? 0],
      };
    }

    const totalMatches = meetings.length;
    return {
      totalMatches,
      playerOneWins,
      playerTwoWins,
      playerOneWinRate: totalMatches > 0 ? playerOneWins / totalMatches : 0,
      playerTwoWinRate: totalMatches > 0 ? playerTwoWins / totalMatches : 0,
      lastGame,
    };
  }

  private buildPlayerMatchups(playerId: number, matches: MatchRecord[]): Record<string, MatchupSnapshot> {
    const matchups: Record<string, MatchupSnapshot> = {};

    for (const match of matches) {
      if (!Array.isArray(match.players) || !match.players.includes(playerId) || match.players.length !== 2) {
        continue;
      }

      const opponentId = match.players.find((id) => id !== playerId);
      if (!opponentId) {
        continue;
      }

      const opponentKey = String(opponentId);
      const record = matchups[opponentKey] ?? {
        wins: 0,
        losses: 0,
        lastPlayedAt: null,
        lastMatchId: null,
      };

      const didWin = match.winner === playerId;
      record.wins += didWin ? 1 : 0;
      record.losses += didWin ? 0 : 1;

      const playedAt = typeof match.recorded_at === "string" ? match.recorded_at : null;
      const matchId = Number.isFinite(match.id) ? match.id : null;

      if (playedAt && (!record.lastPlayedAt || playedAt > record.lastPlayedAt)) {
        record.lastPlayedAt = playedAt;
        record.lastMatchId = matchId;
      }

      matchups[opponentKey] = record;
    }

    return matchups;
  }

  private deriveStatsSnapshot(playerId: number, matches: MatchRecord[]) {
    const computed = this.buildPlayerStats(playerId, matches);
    const wins = computed.wins;
    const losses = computed.losses;
    const matchups = this.buildPlayerMatchups(playerId, matches);

    return {
      matchesPlayed: wins + losses,
      wins,
      losses,
      matchups,
    };
  }

  private recalculateStats(matches: MatchRecord[]): PlayerStatsResult {
    const activeSeason = this.seasonsService.getActiveSeason();
    const currentSeasonId = String(activeSeason.id ?? 1);
    const mmrConfig = activeSeason.mmr;

    const eloByPlayer = calculateEloRatings(
      this.players.map((p) => this.serializePlayer(p)),
      matches,
      mmrConfig,
    );

    const result: PlayerStatsResult = new Map();
    for (const player of this.players) {
      const stats = this.deriveStatsSnapshot(player.id, matches);
      const finalElo = eloByPlayer.get(player.id) ?? null;
      result.set(player.id, {
        seasonId: currentSeasonId,
        matchesPlayed: stats.matchesPlayed,
        wins: stats.wins,
        losses: stats.losses,
        matchups: stats.matchups,
        finalElo,
      });
    }
    return result;
  }

  private applyStats(result: PlayerStatsResult): void {
    for (const player of this.players) {
      const computed = result.get(player.id);
      if (!computed) continue;
      const { seasonId, finalElo, ...stats } = computed;
      const seasons = player.seasons ?? {};
      const existingSeason = seasons[seasonId] ?? {};
      const merged = {
        ...existingSeason,
        ...stats,
        ...(finalElo !== null ? { finalElo } : {}),
      };
      player.seasons = { ...seasons, [seasonId]: merged };
    }
  }

  private async persistStats(result: PlayerStatsResult): Promise<void> {
    this.applyStats(result);
    await this.savePlayers();
  }

  async recalculateAndPersistStats(matches: MatchRecord[]): Promise<void> {
    await this.persistStats(this.recalculateStats(matches));
  }

  recalculateAndApplyStats(matches: MatchRecord[]): void {
    this.applyStats(this.recalculateStats(matches));
  }

  serializeForMatchPreview(playerId: number, matches: MatchRecord[]): Player & {
    currentSeason: PlayerMatchupStats;
    currentSeasonId: number | string;
  } {
    const player = this.getPlayer(playerId);
    if (!player) {
      throw new NotFoundError("Player not found");
    }

    const currentSeasonId = String(this.seasonsService.getActiveSeason().id ?? 1);
    const payload = this.serializePlayer(player);
    return {
      ...payload,
      currentSeason: this.buildPlayerStats(playerId, matches),
      currentSeasonId: Number.isFinite(Number(currentSeasonId))
        ? Number(currentSeasonId)
        : currentSeasonId,
    };
  }
}
