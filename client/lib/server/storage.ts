import "server-only";

import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import { kvDebug } from "@/lib/server/redis";
import type { Match, Season, Tournament } from "@/lib/types";
import type { PlayerRecord } from "@/lib/server/types";

// Vercel previews share production's Redis, so they get their own namespace.
// Locally, each git worktree gets one too (PONGHUB_KEY_PREFIX, set by
// scripts/dev.mjs) so parallel agents don't overwrite each other's data.
// The local override is ignored on Vercel so it can never hide production data.
const KEY_PREFIX = process.env.VERCEL_ENV
  ? process.env.VERCEL_ENV === "preview" ? "preview:" : ""
  : process.env.PONGHUB_KEY_PREFIX ?? "";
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

  private async loadList<T>(key: string): Promise<T[]> {
    return (await this.client.get<T>(key)) ?? [];
  }

  private async saveList<T>(key: string, values: T[]): Promise<void> {
    kvDebug("info", `Persisting ${key}, length=${values.length}`);
    await this.client.set(key, values);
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
