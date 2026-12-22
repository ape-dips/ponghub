import "server-only";

import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import { kvDebug } from "@/lib/server/redis";
import { ServerError, ServiceUnavailableError } from "@/lib/server/errors";
import type { Match, Season, Tournament } from "@/lib/types";
import type { PlayerRecord } from "@/lib/server/types";
import { GROUP_DATA_KEYS, GROUP_KEY, GROUP_WRITE_LOCK } from "@/lib/server/groupKeys.mjs";

// Vercel previews share production's Redis, so they get their own namespace.
// Locally, each git worktree gets one too (PONGHUB_KEY_PREFIX, set by
// scripts/dev.mjs) so parallel agents don't overwrite each other's data.
// The local override is ignored on Vercel so it can never hide production data.
const KEY_PREFIX = process.env.VERCEL_ENV
  ? process.env.VERCEL_ENV === "preview" ? "preview:" : ""
  : process.env.PONGHUB_KEY_PREFIX ?? "";
/** A key outside any group (accounts, counters) with the environment's prefix. */
export const envKey = (name: string): string => `${KEY_PREFIX}${name}`;

// Keys a group owns (lib/server/groupKeys.mjs). Each is stored at KEY_PREFIX + the group's namespace + name;
// the legacy group's namespace is "", so its keys are the same as before groups.
const { players: PLAYERS, matches: MATCHES, seasons: SEASONS, tournaments: TOURNAMENTS, lastMatchId: LAST_MATCH_ID } = GROUP_KEY;
// Every write loads whole lists, changes them and saves them back, often
// across several keys (a match also rewrites players' stats). One lock per
// group serializes those writes so they can't overwrite each other (#140),
// while writes to different groups don't wait for each other.
const WRITE_LOCK = GROUP_WRITE_LOCK;
// Wrong sign-in codes per IP, counted for the login attempt limit. Global, not per group.
const loginFailuresKey = (ip: string) => `${KEY_PREFIX}login-failures:${ip}`;

export type WriteLockOptions = {
  /** Lock expiry, so a crashed request can't block writes for ever. A write must finish well inside it. */
  ttlMs?: number;
  /** How long to wait for another write before answering 503. */
  waitMs?: number;
};

export type KvStorageOptions = WriteLockOptions & {
  /** The group's key namespace (`GroupRef.keyPrefix` in lib/server/groups.ts). Default "": the legacy group. */
  namespace?: string;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type MatchRecord = {
  id: number;
  recorded_at?: string;
  played_at?: string;  // legacy field
  players: unknown;
  winner: unknown;
  scores: unknown;
};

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
  private lockToken: string | null = null;
  private lockOptions: Required<WriteLockOptions>;
  private namespace: string;

  constructor(client?: RedisClient, { namespace = "", ...lockOptions }: KvStorageOptions = {}) {
    this.client = client ?? new UpstashRedisClient();
    this.lockOptions = { ttlMs: 10_000, waitMs: 8_000, ...lockOptions };
    this.namespace = namespace;
  }

  private key(name: string): string {
    return `${KEY_PREFIX}${this.namespace}${name}`;
  }

  holdsWriteLock(): boolean {
    return this.lockToken !== null;
  }

  /** Runs `write` while holding the group's write lock. Saves are refused outside it. */
  async withWriteLock<T>(write: () => Promise<T>): Promise<T> {
    if (this.lockToken) return write();
    const release = await this.holdWriteLock();
    try {
      return await write();
    } finally {
      await release();
    }
  }

  /**
   * Takes the write lock and keeps it until the returned release() is called:
   * for a write that runs around someone else's code (#448: an account's checks
   * and cleanup on both sides of Better Auth's delete). The caller releases it in
   * a finally; it expires after ttlMs regardless. Calling release() again does nothing.
   */
  async holdWriteLock(): Promise<() => Promise<void>> {
    if (this.lockToken) throw new ServerError("Already holding the write lock");
    const token = crypto.randomUUID();
    const deadline = Date.now() + this.lockOptions.waitMs;
    const lockKey = this.key(WRITE_LOCK);
    while (!(await this.client.acquireLock(lockKey, token, this.lockOptions.ttlMs))) {
      if (Date.now() >= deadline) {
        throw new ServiceUnavailableError("Another change is being saved. Try again in a moment.");
      }
      await sleep(20 + Math.random() * 30);
    }
    this.lockToken = token;
    return async () => {
      if (this.lockToken !== token) return;
      this.lockToken = null;
      // If this fails the lock still expires after ttlMs; don't mask the write's own error.
      await this.client.releaseLock(lockKey, token).catch((error: unknown) => {
        kvDebug("error", "Failed to release the write lock:", error);
      });
    };
  }

  private async loadList<T>(key: string): Promise<T[]> {
    return (await this.client.get<T>(key)) ?? [];
  }

  private async saveList<T>(key: string, values: T[]): Promise<void> {
    if (!this.lockToken) {
      throw new ServerError(`Refusing to save ${key} outside withWriteLock(): a concurrent write could be lost`);
    }
    kvDebug("info", `Persisting ${key}, length=${values.length}`);
    await this.client.set(key, values);
  }

  async loadPlayers(): Promise<PlayerRecord[]> {
    return this.loadList<PlayerRecord>(this.key(PLAYERS));
  }

  async savePlayers(players: PlayerRecord[]): Promise<void> {
    await this.saveList(this.key(PLAYERS), players);
  }

  async loadMatches(): Promise<Match[]> {
    const matches = await this.loadList<MatchRecord>(this.key(MATCHES));
    return matches.map(normalizeMatch).filter((m): m is Match => m !== null);
  }

  async saveMatches(matches: Match[]): Promise<void> {
    await this.saveList(this.key(MATCHES), matches.map(matchToRecord));
  }

  /** The highest match id ever handed out, or 0 before the first. A deleted match's id stays used. */
  async loadLastMatchId(): Promise<number> {
    const [id] = await this.loadList<unknown>(this.key(LAST_MATCH_ID));
    return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : 0;
  }

  async saveLastMatchId(id: number): Promise<void> {
    await this.saveList(this.key(LAST_MATCH_ID), [id]);
  }

  /** Wrong sign-in codes from `ip` in its current window, and the ms until the window ends. */
  loginFailures(ip: string): Promise<{ count: number; msLeft: number }> {
    return this.client.readCounter(loginFailuresKey(ip));
  }

  /** Counts a wrong code; the first one starts a window of `windowMs`. Not a list write, so no lock. */
  recordLoginFailure(ip: string, windowMs: number): Promise<number> {
    return this.client.countHit(loginFailuresKey(ip), windowMs);
  }

  clearLoginFailures(ip: string): Promise<void> {
    return this.client.deleteKey(loginFailuresKey(ip));
  }

  async loadSeasons(): Promise<Season[]> {
    return this.loadList<Season>(this.key(SEASONS));
  }

  async saveSeasons(seasons: Season[]): Promise<void> {
    await this.saveList(this.key(SEASONS), seasons);
  }

  /**
   * Deletes every key the group owns (#326), for deleting a league. Only inside
   * withWriteLock(), and never for the legacy group, whose keys are unprefixed.
   */
  async deleteGroupData(): Promise<void> {
    if (!this.lockToken) throw new ServerError("Refusing to delete a group's data outside withWriteLock()");
    if (!this.namespace) throw new ServerError("Refusing to delete the legacy group's data");
    for (const name of GROUP_DATA_KEYS) await this.client.deleteKey(this.key(name));
  }

  async loadTournaments(): Promise<Tournament[]> {
    return this.loadList<Tournament>(this.key(TOURNAMENTS));
  }

  async saveTournaments(tournaments: Tournament[]): Promise<void> {
    await this.saveList(this.key(TOURNAMENTS), tournaments);
  }
}
