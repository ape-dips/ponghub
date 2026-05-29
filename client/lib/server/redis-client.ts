import "server-only";

import { redisRead, redisWrite } from "@/lib/server/redis";
import { ServerError } from "@/lib/server/errors";

export interface RedisClient {
  get<T>(key: string): Promise<T[] | null>;
  set<T>(key: string, value: T[]): Promise<void>;
}

export class UpstashRedisClient implements RedisClient {
  async get<T>(key: string): Promise<T[] | null> {
    let raw: T[] | string | null;
    try {
      raw = await redisRead.get<T[] | string>(key);
    } catch (error) {
      if (process.env.KV_DEBUG) {
        console.error(`[KV DEBUG] Failed to read ${key}:`, error);
      }
      throw error;
    }

    if (typeof raw === "string") {
      if (!raw.trim()) {
        if (process.env.KV_DEBUG) {
          console.warn(`[KV DEBUG] ${key} contains an empty string; treating as empty list`);
        }
        return null;
      }
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          if (process.env.KV_DEBUG) {
            console.info(`[KV DEBUG] ${key} parsed from JSON string, length=${parsed.length}`);
          }
          return parsed as T[];
        }
        throw new ServerError(`${key} must contain a list`);
      } catch (_parseOrValidationError) {
        if (process.env.KV_DEBUG) {
          console.error(`[KV DEBUG] Failed to parse ${key} JSON string`, _parseOrValidationError);
        }
        try {
          const jsonValue = await redisRead.json.get(key);
          if (Array.isArray(jsonValue)) {
            if (process.env.KV_DEBUG) {
              console.info(`[KV DEBUG] ${key} recovered via RedisJSON, length=${jsonValue.length}`);
            }
            return jsonValue as T[];
          }
        } catch {
          // ignore RedisJSON fallback errors
        }
        if (process.env.KV_DEBUG) {
          console.warn(`[KV DEBUG] ${key} could not be parsed; treating as empty list`);
        }
        return null;
      }
    }

    if (raw === null) {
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
          return jsonValue as T[];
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
      return null;
    }

    if (!Array.isArray(raw)) {
      throw new ServerError(`${key} must contain a list`);
    }
    if (process.env.KV_DEBUG) {
      console.info(`[KV DEBUG] ${key} loaded, length=${raw.length}`);
    }
    return raw;
  }

  async set<T>(key: string, value: T[]): Promise<void> {
    try {
      await redisWrite.set(key, value);
    } catch (error) {
      if (process.env.KV_DEBUG) {
        console.error(`[KV DEBUG] Failed to write ${key}:`, error);
      }
      throw error;
    }
  }
}

export class InMemoryRedisClient implements RedisClient {
  private store = new Map<string, unknown[]>();

  async get<T>(key: string): Promise<T[] | null> {
    const value = this.store.get(key);
    return value !== undefined ? (value as T[]) : null;
  }

  async set<T>(key: string, value: T[]): Promise<void> {
    this.store.set(key, [...value]);
  }
}
