import "server-only";

import { kvDebug, kvDebugEnabled, redisRead, redisWrite } from "@/lib/server/redis";
import { ServerError } from "@/lib/server/errors";

export interface RedisClient {
  get<T>(key: string): Promise<T[] | null>;
  set<T>(key: string, value: T[]): Promise<void>;
  /** A single JSON value (an account, an index entry), or null when missing. */
  getValue<T>(key: string): Promise<T | null>;
  setValue<T>(key: string, value: T): Promise<void>;
  acquireLock(key: string, token: string, ttlMs: number): Promise<boolean>;
  releaseLock(key: string, token: string): Promise<void>;
  /** Adds one to a counter that expires `ttlMs` after its first hit; returns the new count. */
  countHit(key: string, ttlMs: number): Promise<number>;
  readCounter(key: string): Promise<{ count: number; msLeft: number }>;
  deleteKey(key: string): Promise<void>;
}

export class UpstashRedisClient implements RedisClient {
  async get<T>(key: string): Promise<T[] | null> {
    let raw: T[] | string | null;
    try {
      raw = await redisRead.get<T[] | string>(key);
    } catch (error) {
      kvDebug("error", `Failed to read ${key}:`, error);
      throw error;
    }

    if (typeof raw === "string") {
      if (!raw.trim()) {
        kvDebug("warn", `${key} contains an empty string; treating as empty list`);
        return null;
      }
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          kvDebug("info", `${key} parsed from JSON string, length=${parsed.length}`);
          return parsed as T[];
        }
        throw new ServerError(`${key} must contain a list`);
      } catch (parseError) {
        kvDebug("error", `Failed to parse ${key} JSON string`, parseError);
        try {
          const jsonValue = await redisRead.json.get(key);
          if (Array.isArray(jsonValue)) {
            kvDebug("info", `${key} recovered via RedisJSON, length=${jsonValue.length}`);
            return jsonValue as T[];
          }
        } catch {
          // ignore RedisJSON fallback errors
        }
        // Never "empty": a read would show nothing, and the next write would
        // save over whatever is there (#141, #142).
        throw new ServerError(`${key} could not be read: it isn't a JSON list`);
      }
    }

    if (raw === null) {
      if (kvDebugEnabled()) {
        let typeInfo = "unknown";
        try {
          typeInfo = await redisRead.type(key);
        } catch {
          // ignore type lookup failures
        }
        kvDebug("warn", `${key} is empty or missing (type: ${typeInfo})`);
      }
      try {
        const jsonValue = await redisRead.json.get(key);
        if (Array.isArray(jsonValue)) {
          kvDebug("info", `${key} loaded via RedisJSON, length=${jsonValue.length}`);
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
    kvDebug("info", `${key} loaded, length=${raw.length}`);
    return raw;
  }

  async set<T>(key: string, value: T[]): Promise<void> {
    try {
      await redisWrite.set(key, value);
    } catch (error) {
      kvDebug("error", `Failed to write ${key}:`, error);
      throw error;
    }
  }

  async getValue<T>(key: string): Promise<T | null> {
    return (await redisRead.get<T>(key)) ?? null;
  }

  async setValue<T>(key: string, value: T): Promise<void> {
    await redisWrite.set(key, value);
  }

  acquireLock(key: string, token: string, ttlMs: number): Promise<boolean> {
    return redisWrite.acquireLock(key, token, ttlMs);
  }

  releaseLock(key: string, token: string): Promise<void> {
    return redisWrite.releaseLock(key, token);
  }

  countHit(key: string, ttlMs: number): Promise<number> {
    return redisWrite.countHit(key, ttlMs);
  }

  readCounter(key: string): Promise<{ count: number; msLeft: number }> {
    return redisRead.readCounter(key);
  }

  deleteKey(key: string): Promise<void> {
    return redisWrite.del(key);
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

  private values = new Map<string, string>();

  async getValue<T>(key: string): Promise<T | null> {
    const raw = this.values.get(key);
    return raw === undefined ? null : (JSON.parse(raw) as T);
  }

  async setValue<T>(key: string, value: T): Promise<void> {
    this.values.set(key, JSON.stringify(value));
  }

  private locks = new Map<string, { token: string; expiresAt: number }>();

  async acquireLock(key: string, token: string, ttlMs: number): Promise<boolean> {
    const held = this.locks.get(key);
    if (held && held.expiresAt > Date.now()) return false;
    this.locks.set(key, { token, expiresAt: Date.now() + ttlMs });
    return true;
  }

  async releaseLock(key: string, token: string): Promise<void> {
    if (this.locks.get(key)?.token === token) this.locks.delete(key);
  }

  private counters = new Map<string, { count: number; expiresAt: number }>();

  async countHit(key: string, ttlMs: number): Promise<number> {
    const live = await this.readCounter(key);
    const count = live.count + 1;
    this.counters.set(key, { count, expiresAt: live.count ? Date.now() + live.msLeft : Date.now() + ttlMs });
    return count;
  }

  async readCounter(key: string): Promise<{ count: number; msLeft: number }> {
    const counter = this.counters.get(key);
    if (!counter || counter.expiresAt <= Date.now()) return { count: 0, msLeft: 0 };
    return { count: counter.count, msLeft: counter.expiresAt - Date.now() };
  }

  async deleteKey(key: string): Promise<void> {
    this.counters.delete(key);
    this.store.delete(key);
    this.values.delete(key);
  }
}
