import "server-only";

import { redisRead, redisWrite } from "@/lib/server/redis";
import { ServerError } from "@/lib/server/errors";
import type { MatchRecord, Season } from "@/lib/types";
import type { PlayerRecord } from "@/lib/server/types";

export type AchievementDefinition = {
  id: string;
  name?: string;
  description?: string;
  target?: number;
};

const PLAYERS_KEY = "players";
const MATCHES_KEY = "matches";
const ACHIEVEMENTS_KEY = "achievements";
const SEASONS_KEY = "seasons";

async function loadList<T>(key: string): Promise<T[]> {
  const data = await redisRead.get<T[]>(key);
  if (!data) {
    return [];
  }
  if (!Array.isArray(data)) {
    throw new ServerError(`${key} must contain a list`);
  }
  return data;
}

async function saveList<T>(key: string, values: T[]): Promise<void> {
  await redisWrite.set(key, values);
}

export class KvStorage {
  async loadPlayers(): Promise<PlayerRecord[]> {
    return loadList<PlayerRecord>(PLAYERS_KEY);
  }

  async savePlayers(players: PlayerRecord[]): Promise<void> {
    await saveList(PLAYERS_KEY, players);
  }

  async loadMatches(): Promise<MatchRecord[]> {
    return loadList<MatchRecord>(MATCHES_KEY);
  }

  async saveMatches(matches: MatchRecord[]): Promise<void> {
    await saveList(MATCHES_KEY, matches);
  }

  async loadAchievements(): Promise<AchievementDefinition[]> {
    return loadList<AchievementDefinition>(ACHIEVEMENTS_KEY);
  }

  async loadSeasons(): Promise<Season[]> {
    return loadList<Season>(SEASONS_KEY);
  }

  async saveSeasons(seasons: Season[]): Promise<void> {
    await saveList(SEASONS_KEY, seasons);
  }
}
