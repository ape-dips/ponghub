import "server-only";

import type { AchievementsService } from "@/lib/server/services/achievements";
import type { SeasonsService } from "@/lib/server/services/seasons";
import type { KvStorage } from "@/lib/server/storage";
import type { PlayerRecord, RawSeasonStats } from "@/lib/server/types";
import type {
  MatchRecord,
  Player,
  PlayerAchievementDefinition,
  PlayerMatchup,
  PlayerMatchupStats,
} from "@/lib/types";
import { ConflictError, NotFoundError } from "@/lib/server/errors";

type MatchupSnapshot = {
  wins: number;
  losses: number;
  lastPlayedAt: string | null;
  lastMatchId: number | null;
};

export class PlayerService {
  private playersNeedPersist = false;
  players: PlayerRecord[];

  private constructor(
    private storage: KvStorage,
    private achievementsService: AchievementsService,
    private seasonsService: SeasonsService,
    players: PlayerRecord[],
  ) {
    this.players = players;
  }

  static async create(
    storage: KvStorage,
    achievementsService: AchievementsService,
    seasonsService: SeasonsService,
  ): Promise<PlayerService> {
    const service = new PlayerService(storage, achievementsService, seasonsService, []);
    service.players = await service.loadPlayers();
    return service;
  }

  private async loadPlayers(): Promise<PlayerRecord[]> {
    const players: PlayerRecord[] = [];
    const records = await this.storage.loadPlayers();
    for (const record of records) {
      const normalized = this.normalizePlayerRecord(record as PlayerRecord);
      if (JSON.stringify(normalized) !== JSON.stringify(record)) {
        this.playersNeedPersist = true;
      }
      players.push(normalized);
    }
    if (this.playersNeedPersist) {
      await this.savePlayers(players);
    }
    return players;
  }

  private async savePlayers(players: PlayerRecord[] = this.players): Promise<void> {
    if (!this.playersNeedPersist) {
      return;
    }
    await this.storage.savePlayers(players);
    this.playersNeedPersist = false;
  }

  private defaultStats(): RawSeasonStats {
    return {
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      finalElo: null,
      bestElo: null,
      worstElo: null,
      matchups: {},
    };
  }

  private normalizeEloSnapshot(value: unknown): number | null {
    if (value === null || value === undefined) {
      return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  }

  private normalizeMatchups(raw: unknown): Record<string, MatchupSnapshot> {
    const matchups: Record<string, MatchupSnapshot> = {};
    if (!raw || typeof raw !== "object") {
      return matchups;
    }

    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      const opponentId = Number.parseInt(key, 10);
      if (!Number.isFinite(opponentId)) {
        continue;
      }

      if (!value || typeof value !== "object") {
        continue;
      }

      const record = value as Record<string, unknown>;
      const wins = Number(record.wins ?? 0);
      const losses = Number(record.losses ?? 0);
      const lastPlayedAt = typeof record.lastPlayedAt === "string" ? record.lastPlayedAt : null;
      const lastMatchIdRaw = record.lastMatchId;
      const lastMatchId = Number.isFinite(lastMatchIdRaw as number)
        ? Number(lastMatchIdRaw)
        : typeof lastMatchIdRaw === "string" && lastMatchIdRaw.trim().length > 0
          ? Number.parseInt(lastMatchIdRaw, 10)
          : null;

      matchups[String(opponentId)] = {
        wins: Math.max(Math.trunc(wins), 0),
        losses: Math.max(Math.trunc(losses), 0),
        lastPlayedAt,
        lastMatchId: Number.isFinite(lastMatchId) ? lastMatchId : null,
      };
    }

    return matchups;

    return matchups;
  }

  private normalizePlayerRecord(player: PlayerRecord): PlayerRecord {
    const normalized: PlayerRecord = { ...player };

    for (const field of ["title", "achievements"]) {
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

    const matchups = statsObject ? this.normalizeMatchups(statsObject.matchups) : {};
    const finalElo = statsObject ? this.normalizeEloSnapshot(statsObject.finalElo) : null;
    const bestElo = statsObject ? this.normalizeEloSnapshot(statsObject.bestElo) : null;
    const worstElo = statsObject ? this.normalizeEloSnapshot(statsObject.worstElo) : null;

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
      normalizedSeasons[currentSeasonId] = this.defaultStats();
    }

    delete (normalized as Record<string, unknown>).stats;
    delete (normalized as Record<string, unknown>).season_1;

    normalized.seasons = normalizedSeasons;
    normalized.achievement_unlocked = this.achievementsService.sanitizeIds(normalized.achievement_unlocked);

    return normalized;
  }

  private serializeMatchups(matchupsRaw: unknown): PlayerMatchup[] {
    if (!matchupsRaw || typeof matchupsRaw !== "object") {
      return [];
    }

    const payload: PlayerMatchup[] = [];
    for (const [opponentIdRaw, record] of Object.entries(matchupsRaw as Record<string, unknown>)) {
      const opponentId = Number.parseInt(opponentIdRaw, 10);
      if (!Number.isFinite(opponentId)) {
        continue;
      }

      const stats = record as Record<string, unknown>;
      const wins = Math.trunc(Number(stats?.wins ?? 0) || 0);
      const losses = Math.trunc(Number(stats?.losses ?? 0) || 0);
      const total = wins + losses;
      const lastPlayedAt = typeof stats?.lastPlayedAt === "string" ? stats.lastPlayedAt : null;
      const lastMatchId = Number.isFinite(stats?.lastMatchId as number)
        ? Number(stats.lastMatchId)
        : null;

      const opponent = this.getPlayer(opponentId);
      payload.push({
        opponentId,
        opponentName: opponent?.name ?? "Unknown",
        wins: Math.max(wins, 0),
        losses: Math.max(losses, 0),
        total: Math.max(total, 0),
        winRate: total ? wins / total : 0,
        lastPlayedAt,
        lastMatchId,
      });
    }

    return payload.sort((a, b) => a.opponentName.localeCompare(b.opponentName));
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
      const finalElo = this.normalizeEloSnapshot(stats.finalElo ?? null);
      const bestElo = this.normalizeEloSnapshot(stats.bestElo ?? null);
      const worstElo = this.normalizeEloSnapshot(stats.worstElo ?? null);

      serializedSeasons[String(seasonId)] = {
        matchesPlayed,
        wins,
        losses,
        winRate: Number.isFinite(winRate) ? Number(winRate.toFixed(4)) : 0,
        finalElo,
        bestElo,
        worstElo,
        matchups: this.serializeMatchups(stats.matchups),
      };
    }

    const achievementIds = this.achievementsService.sanitizeIds(player.achievement_unlocked);
    const definitions = this.achievementsService.definitions;
    const achievementDefinitions: PlayerAchievementDefinition[] = achievementIds
      .map((identifier) => definitions[identifier])
      .filter(
        (definition) =>
          definition &&
          typeof definition.name === "string" &&
          typeof definition.description === "string",
      )
      .map((definition) => ({
        id: definition.id,
        name: definition.name as string,
        description: definition.description as string,
        target: definition.target,
      }));

    return {
      id: player.id,
      name: player.name,
      seasons: serializedSeasons,
      achievement_unlocked: achievementIds,
      achievements: achievementDefinitions,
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
    return this.serializeMatchups(snapshot.matchups);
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
      seasons: { [currentSeasonId]: this.defaultStats() },
      achievement_unlocked: [],
      achievements: [],
    };

    this.players.push(player);
    this.playersNeedPersist = true;
    await this.savePlayers();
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
    this.playersNeedPersist = true;
    await this.savePlayers();
    return this.serializePlayer(player);
  }

  async deletePlayer(playerId: number): Promise<void> {
    const index = this.players.findIndex((player) => player.id === playerId);
    if (index === -1) {
      throw new NotFoundError("Player not found");
    }

    this.players.splice(index, 1);
    this.playersNeedPersist = true;
    await this.savePlayers();
  }

  nextPlayerId(): number {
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

  buildPlayerStats(playerId: number, matches: MatchRecord[]): PlayerMatchupStats {
    const playerMatches = matches.filter((match) => match.players?.includes(playerId));
    const wins = playerMatches.filter((match) => match.winner === playerId).length;
    const losses = playerMatches.length - wins;

    let lastGame: PlayerMatchupStats["lastGame"] = null;
    if (playerMatches.length > 0) {
      const mostRecent = [...playerMatches].sort((a, b) =>
        (a.played_at ?? "").localeCompare(b.played_at ?? ""),
      )[playerMatches.length - 1];
      const opponentId = mostRecent.players?.find((id) => id !== playerId);
      const opponent = opponentId ? this.getPlayer(opponentId) : undefined;
      const scores = this.scoresByPlayer(mostRecent);

      lastGame = {
        matchId: mostRecent.id,
        playedAt: mostRecent.played_at,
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
        (a.played_at ?? "").localeCompare(b.played_at ?? ""),
      )[meetings.length - 1];
      const scores = this.scoresByPlayer(mostRecent);
      const winnerId = mostRecent.winner;
      const winnerRecord = this.getPlayer(winnerId);

      lastGame = {
        matchId: mostRecent.id,
        playedAt: mostRecent.played_at,
        winnerId,
        winnerName: winnerRecord?.name ?? "Unknown",
        scores: [scores[playerOneId] ?? 0, scores[playerTwoId] ?? 0],
      };
    }

    return {
      totalMatches: meetings.length,
      playerOneWins,
      playerTwoWins,
      lastGame,
    };
  }

  buildPlayerMatchups(playerId: number, matches: MatchRecord[]): Record<string, MatchupSnapshot> {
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

      const playedAt = typeof match.played_at === "string" ? match.played_at : null;
      const matchId = Number.isFinite(match.id) ? match.id : null;

      if (playedAt && (!record.lastPlayedAt || playedAt > record.lastPlayedAt)) {
        record.lastPlayedAt = playedAt;
        record.lastMatchId = matchId;
      }

      matchups[opponentKey] = record;
    }

    return matchups;
  }

  deriveStatsSnapshot(playerId: number, matches: MatchRecord[]) {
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

  async ensureProfiles(matches: MatchRecord[], persist = false): Promise<void> {
    let changed = false;
    const currentSeasonId = String(this.seasonsService.getActiveSeason().id ?? 1);

    for (const player of this.players) {
      const stats = this.deriveStatsSnapshot(player.id, matches);
      const seasons = player.seasons ?? {};
      const existingSeason = seasons[currentSeasonId] ?? {};
      const merged = { ...existingSeason, ...stats };
      const isDifferent = JSON.stringify(existingSeason) !== JSON.stringify(merged);

      if (isDifferent) {
        player.seasons = { ...seasons, [currentSeasonId]: merged };
        changed = true;
      }
    }

    if (persist && (changed || this.playersNeedPersist)) {
      this.playersNeedPersist = true;
      await this.savePlayers();
    }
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
