import type { PlayerAchievementDefinition } from "@/lib/types";

export type RawMatchupRecord = {
  wins: number;
  losses: number;
  lastPlayedAt?: string | null;
  lastMatchId?: number | null;
};

export type RawSeasonStats = {
  matchesPlayed: number;
  wins: number;
  losses: number;
  finalElo?: number | null;
  bestElo?: number | null;
  worstElo?: number | null;
  matchups?: Record<string, RawMatchupRecord>;
  winRate?: number;
};

export type PlayerRecord = {
  id: number;
  name: string;
  seasons: Record<string, RawSeasonStats>;
  achievement_unlocked: string[];
  achievements?: PlayerAchievementDefinition[];
  stats?: unknown;
  season_1?: unknown;
  title?: unknown;
};
