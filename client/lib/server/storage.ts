import "server-only";

import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import type { MatchRecord, Season, Tournament } from "@/lib/types";
import type { PlayerRecord } from "@/lib/server/types";

const KEY_PREFIX = process.env.VERCEL_ENV === "preview" ? "preview:" : "";
const PLAYERS_KEY = `${KEY_PREFIX}players`;
const MATCHES_KEY = `${KEY_PREFIX}matches`;
const SEASONS_KEY = `${KEY_PREFIX}seasons`;
const TOURNAMENTS_KEY = `${KEY_PREFIX}tournaments`;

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

function normalizeMatch(match: MatchRecord & { played_at?: string }): MatchRecord {
  if (!match.recorded_at && match.played_at) {
    return { ...match, recorded_at: match.played_at, played_at: undefined } as MatchRecord;
  }
  return match;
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

  async loadMatches(): Promise<MatchRecord[]> {
    const matches = await this.loadList<MatchRecord>(MATCHES_KEY);
    return matches.map(normalizeMatch);
  }

  async loadMatchesFresh(): Promise<MatchRecord[]> {
    const matches = await this.loadList<MatchRecord>(MATCHES_KEY, { bypassCache: true });
    return matches.map(normalizeMatch);
  }

  async saveMatches(matches: MatchRecord[]): Promise<void> {
    await this.saveList(MATCHES_KEY, matches);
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
