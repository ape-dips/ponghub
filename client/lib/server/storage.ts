import "server-only";

import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import type { Match, Season, Tournament } from "@/lib/types";
import type { PlayerRecord } from "@/lib/server/types";

const KEY_PREFIX = process.env.VERCEL_ENV === "preview" ? "preview:" : "";
const PLAYERS_KEY = `${KEY_PREFIX}players`;
const MATCHES_KEY = `${KEY_PREFIX}matches`;
const SEASONS_KEY = `${KEY_PREFIX}seasons`;
const TOURNAMENTS_KEY = `${KEY_PREFIX}tournaments`;

type MatchRecord = {
  id: number;
  recorded_at?: string;
  played_at?: string;  // legacy field
  players: unknown;
  winner: unknown;
  scores: unknown;
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const listCache = new Map<string, { value: unknown[]; expiresAt: number }>();

const isTruthy = (value: string | undefined): boolean => {
  if (!value) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized !== "0" && normalized !== "false" && normalized !== "no" && normalized !== "off";
};

const isMemoryCacheEnabled = (): boolean => isTruthy(process.env.PONGHUB_ENABLE_MEMORY_CACHE);

function cloneList<T>(value: T[]): T[] {
  if (typeof structuredClone === "function") {
    return structuredClone(value) as T[];
  }
  return JSON.parse(JSON.stringify(value)) as T[];
}

function getCachedList<T>(key: string): T[] | null {
  if (!isMemoryCacheEnabled()) {
    return null;
  }
  const cached = listCache.get(key);
  if (!cached) {
    return null;
  }
  if (Date.now() >= cached.expiresAt) {
    listCache.delete(key);
    return null;
  }
  if (process.env.KV_DEBUG) {
    console.info(`[KV DEBUG] Cache hit for ${key}`);
  }
  return cloneList(cached.value as T[]);
}

function setCachedList<T>(key: string, value: T[]): void {
  if (!isMemoryCacheEnabled()) {
    return;
  }
  listCache.set(key, {
    value: cloneList(value),
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

function normalizeMatch(raw: MatchRecord): Match | null {
  const recordedAt = raw.recorded_at ?? raw.played_at;
  const id = raw.id;

  if (typeof id !== "number" || !Number.isFinite(id)) {
    console.warn("[storage] Skipping match record with missing/invalid id:", raw);
    return null;
  }

  if (!Array.isArray(raw.players) || (raw.players as unknown[]).length !== 2) {
    console.warn("[storage] Skipping match record with invalid playerIds:", raw);
    return null;
  }
  const [p1, p2] = raw.players as unknown[];
  if (typeof p1 !== "number" || typeof p2 !== "number") {
    console.warn("[storage] Skipping match record with non-number playerIds:", raw);
    return null;
  }

  if (typeof raw.winner !== "number") {
    console.warn("[storage] Skipping match record with non-number winnerId:", raw);
    return null;
  }

  return {
    id,
    recordedAt: recordedAt ?? "",
    playerIds: [p1, p2],
    winnerId: raw.winner,
    scores: raw.scores as [number, number],
  };
}

function matchToRecord(match: Match): object {
  return {
    id: match.id,
    recorded_at: match.recordedAt,
    players: match.playerIds,
    winner: match.winnerId,
    scores: match.scores,
  };
}

export class KvStorage {
  private client: RedisClient;

  constructor(client?: RedisClient) {
    this.client = client ?? new UpstashRedisClient();
  }

  private async loadList<T>(
    key: string,
    options: { bypassCache?: boolean } = {},
  ): Promise<T[]> {
    if (!options.bypassCache) {
      const cached = getCachedList<T>(key);
      if (cached) {
        return cached;
      }
    }

    const data = await this.client.get<T>(key);
    if (data === null) {
      return [];
    }
    setCachedList(key, data);
    if (process.env.KV_DEBUG) {
      console.info(`[KV DEBUG] ${key} cached, length=${data.length}`);
    }
    return cloneList(data);
  }

  private async saveList<T>(key: string, values: T[]): Promise<void> {
    if (process.env.KV_DEBUG) {
      console.info(`[KV DEBUG] Persisting ${key}, length=${values.length}`);
    }
    await this.client.set(key, values);
    setCachedList(key, values);
  }

  clearListCache(key: string): void {
    listCache.delete(key);
  }

  clearRelatedCaches(): void {
    listCache.delete(PLAYERS_KEY);
    listCache.delete(MATCHES_KEY);
    listCache.delete(SEASONS_KEY);
    listCache.delete(TOURNAMENTS_KEY);
  }

  async loadPlayers(): Promise<PlayerRecord[]> {
    return this.loadList<PlayerRecord>(PLAYERS_KEY);
  }

  async savePlayers(players: PlayerRecord[]): Promise<void> {
    await this.saveList(PLAYERS_KEY, players);
  }

  async loadMatches(): Promise<Match[]> {
    const matches = await this.loadList<MatchRecord>(MATCHES_KEY);
    return matches.map(normalizeMatch).filter((m): m is Match => m !== null);
  }

  async loadMatchesFresh(): Promise<Match[]> {
    const matches = await this.loadList<MatchRecord>(MATCHES_KEY, { bypassCache: true });
    return matches.map(normalizeMatch).filter((m): m is Match => m !== null);
  }

  async saveMatches(matches: Match[]): Promise<void> {
    await this.saveList(MATCHES_KEY, matches.map(matchToRecord));
  }

  async loadSeasons(): Promise<Season[]> {
    return this.loadList<Season>(SEASONS_KEY);
  }

  async saveSeasons(seasons: Season[]): Promise<void> {
    await this.saveList(SEASONS_KEY, seasons);
  }

  async loadTournaments(): Promise<Tournament[]> {
    return this.loadList<Tournament>(TOURNAMENTS_KEY);
  }

  async saveTournaments(tournaments: Tournament[]): Promise<void> {
    await this.saveList(TOURNAMENTS_KEY, tournaments);
  }
}
