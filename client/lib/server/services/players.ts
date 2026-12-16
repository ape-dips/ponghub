import "server-only";

import type { SeasonsService } from "@/lib/server/services/seasons";
import type { KvStorage } from "@/lib/server/storage";
import type { PlayerRecord, RawSeasonStats } from "@/lib/server/types";
import type { Match, Player, PlayerIdentity, PlayerMatchup, PlayerMatchupStats, HeadToHeadStats } from "@/lib/types";
import { freePlayerName } from "@/lib/listedPlayers";
import { hideRecord, linkRecord, unlinkRecord } from "@/lib/server/services/playerLinkRecords";
import { ConflictError, NotFoundError } from "@/lib/server/errors";
import { calculateEloRatings } from "@/lib/elo";
import {
  defaultStats,
  normalizeEloSnapshot,
  normalizeMatchups,
  serializeMatchups,
} from "@/features/players/domain/playerRecordUtils";
import {
  buildHeadToHead as buildHeadToHeadPure,
  buildPlayerStats,
  deriveStatsSnapshot as deriveStatsSnapshotPure,
} from "@/lib/playerStats";
import type { MatchupSnapshot } from "@/lib/playerStats";

type PlayerStatEntry = {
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
    private readonly getMatchRecords: () => Match[],
  ) {
    this.players = players;
  }

  static async create(
    storage: KvStorage,
    seasonsService: SeasonsService,
    getMatchRecords: () => Match[],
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
    // Reads don't hold the write lock, so they normalize in memory only; the
    // next write saves the normalized records.
    if (changed && this.storage.holdsWriteLock()) {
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
    if ((normalized.hidden as unknown) !== true) delete normalized.hidden;
    if (typeof normalized.nameBeforeLink !== "string") delete normalized.nameBeforeLink;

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
      ...(player.hidden ? { hidden: true as const } : {}),
    };
  }

  listPlayers(): Player[] {
    return this.players.map((player) => this.serializePlayer(player));
  }

  getPlayer(playerId: number): PlayerRecord | undefined {
    return this.players.find((player) => player.id === playerId);
  }

  getPlayerMatchups(playerId: number, matches: Match[]): PlayerMatchup[] {
    if (!this.getPlayer(playerId)) {
      throw new NotFoundError("Player not found");
    }
    const snapshot = deriveStatsSnapshotPure(playerId, matches, this.listPlayers());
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
    if (matches.some((match) => match.playerIds.includes(playerId))) {
      throw new ConflictError("Cannot delete a player that has recorded matches");
    }

    this.players.splice(index, 1);
    await this.savePlayers();
    await this.recalculateAndPersistStats(matches);
  }

  /** A player for an account that just joined (#332), named after it: `name`, or `name 2` when another player has it. */
  createLinkedPlayer(name: string): Promise<Player> {
    return this.createPlayer(freePlayerName(this.players, name));
  }

  /** Links the player to an account (#332; see linkRecord), and saves. */
  async linkTo(playerId: number, name: string, { rename = false } = {}): Promise<PlayerIdentity> {
    const linked = linkRecord(this.players, playerId, name, rename);
    await this.savePlayers();
    return linked;
  }

  /** Unlinks the player from its account (#343): its name from before the link back. Gone already: nothing to do. */
  async unlink(playerId: number): Promise<void> {
    if (unlinkRecord(this.players, playerId)) await this.savePlayers();
  }

  /** Hides the player when its account leaves the league (#332). Gone already: nothing to do. */
  async hide(playerId: number): Promise<void> {
    if (hideRecord(this.players, playerId)) await this.savePlayers();
  }

  private nextPlayerId(): number {
    return this.players.length ? Math.max(...this.players.map((player) => player.id)) + 1 : 1;
  }

  currentSeasonId(): number | string {
    const seasonId = String(this.seasonsService.getActiveSeason().id ?? 1);
    return Number.isFinite(Number(seasonId)) ? Number(seasonId) : seasonId;
  }

  buildHeadToHead(playerOneId: number, playerTwoId: number, matches: Match[]): HeadToHeadStats {
    return buildHeadToHeadPure(playerOneId, playerTwoId, matches, (id) => this.getPlayer(id)?.name);
  }

  private recalculateStats(matches: Match[]): PlayerStatsResult {
    const activeSeason = this.seasonsService.getActiveSeason();
    const currentSeasonId = String(activeSeason.id ?? 1);
    const mmrConfig = activeSeason.mmr;
    const serializedPlayers = this.listPlayers();

    const eloByPlayer = calculateEloRatings(serializedPlayers, matches, mmrConfig);

    const result: PlayerStatsResult = new Map();
    for (const player of this.players) {
      const stats = deriveStatsSnapshotPure(player.id, matches, serializedPlayers);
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

  async recalculateAndPersistStats(matches: Match[]): Promise<void> {
    await this.persistStats(this.recalculateStats(matches));
  }

  recalculateAndApplyStats(matches: Match[]): void {
    this.applyStats(this.recalculateStats(matches));
  }

  serializeForMatchPreview(playerId: number, matches: Match[]): Player & {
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
      currentSeason: buildPlayerStats(playerId, matches, this.listPlayers()),
      currentSeasonId: Number.isFinite(Number(currentSeasonId))
        ? Number(currentSeasonId)
        : currentSeasonId,
    };
  }
}
