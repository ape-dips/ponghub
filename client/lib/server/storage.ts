import "server-only";

import { redisRead, redisWrite } from "@/lib/server/redis";
import { ServerError } from "@/lib/server/errors";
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

async function loadList<T>(
  key: string,
  options: { bypassCache?: boolean } = {},
): Promise<T[]> {
  if (!options.bypassCache) {
    const cached = getCachedList<T>(key);
    if (cached) {
      return cached;
    }
  }

  let data: T[] | string | null;
  try {
    data = await redisRead.get<T[] | string>(key);
  } catch (error) {
    if (process.env.KV_DEBUG) {
      console.error(`[KV DEBUG] Failed to read ${key}:`, error);
    }
    throw error;
  }
  if (typeof data === "string") {
    if (!data.trim()) {
      if (process.env.KV_DEBUG) {
        console.warn(`[KV DEBUG] ${key} contains an empty string; treating as empty list`);
      }
      return [];
    }
    try {
      const parsed = JSON.parse(data) as unknown;
      if (Array.isArray(parsed)) {
        setCachedList(key, parsed as T[]);
        if (process.env.KV_DEBUG) {
          console.info(`[KV DEBUG] ${key} parsed from JSON string, length=${parsed.length}`);
        }
        return cloneList(parsed as T[]);
      }
      throw new ServerError(`${key} must contain a list`);
    } catch (error) {
      if (process.env.KV_DEBUG) {
        console.error(`[KV DEBUG] Failed to parse ${key} JSON string`, error);
      }
      try {
        const jsonValue = await redisRead.json.get(key);
        if (Array.isArray(jsonValue)) {
          if (process.env.KV_DEBUG) {
            console.info(`[KV DEBUG] ${key} recovered via RedisJSON, length=${jsonValue.length}`);
          }
          setCachedList(key, jsonValue as T[]);
          return cloneList(jsonValue as T[]);
        }
      } catch {
        // ignore RedisJSON fallback errors
      }
      if (process.env.KV_DEBUG) {
        console.warn(`[KV DEBUG] ${key} could not be parsed; treating as empty list`);
      }
      return [];
    }
  }

  if (!data) {
    if (process.env.KV_DEBUG) {
      let typeInfo = "unknown";
      try {
        typeInfo = await redisRead.type(key);
      } catch {
        // ignore type lookup failures
      }
      console.warn(`[KV DEBUG] ${key} is empty or missing (type: ${typeInfo})`);
    }
    try {
      const jsonValue = await redisRead.json.get(key);
      if (Array.isArray(jsonValue)) {
        if (process.env.KV_DEBUG) {
          console.info(`[KV DEBUG] ${key} loaded via RedisJSON, length=${jsonValue.length}`);
        }
        setCachedList(key, jsonValue as T[]);
        return cloneList(jsonValue as T[]);
      }
    } catch {
      // ignore RedisJSON fallback errors
    }
    let typeInfo = "unknown";
    try {
      typeInfo = await redisRead.type(key);
    } catch {
      // ignore
    }
    if (typeInfo && typeInfo !== "none") {
      throw new ServerError(`${key} exists but could not be read (type: ${typeInfo})`);
    }
    return [];
  }
  setCachedList(key, data);
  if (process.env.KV_DEBUG) {
    console.info(`[KV DEBUG] ${key} loaded, length=${data.length}`);
  }
  if (!Array.isArray(data)) {
    throw new ServerError(`${key} must contain a list`);
  }
  return data;
}

async function saveList<T>(key: string, values: T[]): Promise<void> {
  try {
    if (process.env.KV_DEBUG) {
      console.info(`[KV DEBUG] Persisting ${key}, length=${values.length}`);
    }
    await redisWrite.set(key, values);
    setCachedList(key, values);
  } catch (error) {
    if (process.env.KV_DEBUG) {
      console.error(`[KV DEBUG] Failed to write ${key}:`, error);
    }
    throw error;
  }
}

export class KvStorage {
  clearListCache(key: string): void {
    listCache.delete(key);
  }

  clearRelatedCaches(): void {
    listCache.delete(PLAYERS_KEY);
    listCache.delete(MATCHES_KEY);
  }

  async loadPlayers(): Promise<PlayerRecord[]> {
    return loadList<PlayerRecord>(PLAYERS_KEY);
  }

  async savePlayers(players: PlayerRecord[]): Promise<void> {
    await saveList(PLAYERS_KEY, players);
  }

  async loadMatches(): Promise<MatchRecord[]> {
    return loadList<MatchRecord>(MATCHES_KEY);
  }

  async loadMatchesFresh(): Promise<MatchRecord[]> {
    return loadList<MatchRecord>(MATCHES_KEY, { bypassCache: true });
  }

  async saveMatches(matches: MatchRecord[]): Promise<void> {
    await saveList(MATCHES_KEY, matches);
  }

  async loadSeasons(): Promise<Season[]> {
    return loadList<Season>(SEASONS_KEY);
  }

  async saveSeasons(seasons: Season[]): Promise<void> {
    await saveList(SEASONS_KEY, seasons);
  }

  async loadTournaments(): Promise<Tournament[]> {
    return loadList<Tournament>(TOURNAMENTS_KEY);
  }

  async saveTournaments(tournaments: Tournament[]): Promise<void> {
    await saveList(TOURNAMENTS_KEY, tournaments);
  }
}
