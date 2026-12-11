import "server-only";

import { addMissingThirdPlace } from "@/lib/tournamentKnockout";
import type { Tournament, TournamentMatch } from "@/lib/types";

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);

/** Old matches stored one record id in `matchRecordId`; now it's `matchRecordIds`. */
function normalizeMatch(raw: Raw): TournamentMatch {
  const { matchRecordId, ...match } = raw;
  const ids = Array.isArray(match.matchRecordIds) && match.matchRecordIds.length ? (match.matchRecordIds as number[]) : undefined;
  return {
    ...(match as TournamentMatch),
    matchRecordIds: ids ?? (typeof matchRecordId === "number" ? [matchRecordId] : undefined),
  };
}

/**
 * Upgrades a stored tournament to the current shape in memory; the next write
 * saves it (CLAUDE.md, legacy normalization). Tournaments from the old bracket
 * format (`stageId`, `bracket`, `seasonMatchLinks`, #208) have no `matches`, so
 * they load with an empty bracket instead of crashing the pages. Fields this
 * code doesn't know are kept. Entries without an id can't be addressed and are
 * dropped. Active tournaments from before third-place matches get one.
 */
export function normalizeTournament(raw: unknown): Tournament | null {
  if (!isObject(raw) || (typeof raw.id !== "string" && typeof raw.id !== "number")) return null;
  const winnerId = typeof raw.winnerId === "number" ? raw.winnerId : undefined;
  const status = raw.status === "active" || raw.status === "completed" ? raw.status : winnerId ? "completed" : "active";
  const tournament: Tournament = {
    ...(raw as Partial<Tournament>),
    id: String(raw.id),
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name : "Tournament",
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date(0).toISOString(),
    status,
    winnerId,
    participantIds: Array.isArray(raw.participantIds) ? raw.participantIds.filter((id) => typeof id === "number") : [],
    matches: Array.isArray(raw.matches) ? raw.matches.filter(isObject).map(normalizeMatch) : [],
  };
  addMissingThirdPlace(tournament);
  return tournament;
}

export function normalizeTournaments(raw: unknown[]): Tournament[] {
  return raw.map(normalizeTournament).filter((t): t is Tournament => t !== null);
}
