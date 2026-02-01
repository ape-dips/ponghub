import type { PlayerMatchup } from "@/lib/types";
import type { RawSeasonStats } from "@/lib/server/types";

export type MatchupSnapshot = {
  wins: number;
  losses: number;
  lastPlayedAt: string | null;
  lastMatchId: number | null;
};

export const defaultStats = (): RawSeasonStats => ({
  matchesPlayed: 0,
  wins: 0,
  losses: 0,
  finalElo: null,
  bestElo: null,
  worstElo: null,
  matchups: {},
});

export const normalizeEloSnapshot = (value: unknown): number | null => {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
};

export const normalizeMatchups = (raw: unknown): Record<string, MatchupSnapshot> => {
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
};

export const serializeMatchups = (
  matchupsRaw: unknown,
  lookupOpponentName: (opponentId: number) => string | undefined,
): PlayerMatchup[] => {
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
    const lastMatchId = Number.isFinite(stats?.lastMatchId as number) ? Number(stats.lastMatchId) : null;

    payload.push({
      opponentId,
      opponentName: lookupOpponentName(opponentId) ?? "Unknown",
      wins: Math.max(wins, 0),
      losses: Math.max(losses, 0),
      total: Math.max(total, 0),
      winRate: total ? wins / total : 0,
      lastPlayedAt,
      lastMatchId,
    });
  }

  return payload.sort((a, b) => a.opponentName.localeCompare(b.opponentName));
};
