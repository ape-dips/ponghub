import "server-only";

import { randomInt, randomUUID } from "node:crypto";
import { BadRequestError } from "@/lib/server/errors";
import { drawGroups, defaultGroupCount, maxGroupCount, roundRobinMatches } from "@/lib/tournamentGroups";
import { buildKnockout, groupKnockoutOrder } from "@/lib/tournamentKnockout";
import { isTournamentFormat } from "@/lib/tournamentSeries";
import type { Tournament, TournamentFormats, TournamentKind } from "@/lib/types";

export const MAX_PARTICIPANTS = 64;

/** A cryptographic number in [0, 1) for the group draw: nobody can predict or replay it. */
const secureRandom = () => randomInt(2 ** 47) / 2 ** 47;

/** The create request's optional fields, as the route parsed them (unvalidated). */
export type TournamentOptions = {
  kind?: unknown;
  groupCount?: unknown;
  advancePerGroup?: unknown;
  anyOrder?: unknown;
  formats?: unknown;
};

/** Checks the name and participant list; returns the trimmed name. */
export function validateEntry(name: string, participantIds: number[], playerExists: (id: number) => boolean): string {
  const trimmed = name.trim();
  if (!trimmed) throw new BadRequestError("Tournament name is required");
  if (participantIds.length < 2) throw new BadRequestError("At least 2 participants are required");
  if (participantIds.length > MAX_PARTICIPANTS) {
    throw new BadRequestError(`Maximum ${MAX_PARTICIPANTS} participants allowed`);
  }
  if (new Set(participantIds).size !== participantIds.length) {
    throw new BadRequestError("Duplicate participant IDs are not allowed");
  }
  for (const id of participantIds) {
    if (!playerExists(id)) throw new BadRequestError(`Player ${id} not found`);
  }
  return trimmed;
}

/** Validates series lengths for a `kind` tournament; undefined or null means none. */
export function parseFormats(value: unknown, kind: TournamentKind): TournamentFormats | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new BadRequestError("formats must be an object with group, knockout and final");
  }
  const { group, knockout, final } = value as Record<string, unknown>;
  if (kind === "knockout" && group !== undefined) {
    throw new BadRequestError("A knockout tournament has no group matches: leave out formats.group");
  }
  const fields: [string, unknown][] = [...(kind === "groups" ? [["group", group] as [string, unknown]] : []), ["knockout", knockout], ["final", final]];
  for (const [key, format] of fields) {
    if (!isTournamentFormat(format)) throw new BadRequestError(`formats.${key} must be bo1, bo3, bo5 or bo7`);
  }
  return kind === "groups" ? { group, knockout, final } as TournamentFormats : { knockout, final } as TournamentFormats;
}

function parseKind(kind: unknown): TournamentKind {
  if (kind === undefined || kind === null || kind === "knockout") return "knockout";
  if (kind === "groups") return "groups";
  throw new BadRequestError("kind must be knockout or groups");
}

/** Validates the group options for `players` participants, filling in the defaults. */
export function parseGroupOptions(players: number, options: TournamentOptions) {
  const most = maxGroupCount(players);
  if (most < 1) throw new BadRequestError("A groups tournament needs at least 3 players");
  const groupCount = options.groupCount ?? defaultGroupCount(players);
  if (typeof groupCount !== "number" || !Number.isInteger(groupCount) || groupCount < 1 || groupCount > most) {
    throw new BadRequestError(
      `groupCount must be a whole number from 1 to ${most}: every group needs at least 3 of the ${players} players`,
    );
  }
  const advancePerGroup = options.advancePerGroup ?? 2;
  if (advancePerGroup !== 1 && advancePerGroup !== 2) throw new BadRequestError("advancePerGroup must be 1 or 2");
  if (groupCount * advancePerGroup < 2) {
    throw new BadRequestError("At least 2 players must go through to the knockout");
  }
  return { groupCount, advancePerGroup } as const;
}

/**
 * A new tournament for participants already sorted best seed first. A groups
 * tournament gets its groups, every group match, and the knockout matches with
 * nobody placed yet, so the bracket's shape is known from the start.
 */
export function buildTournament(name: string, seededIds: number[], options: TournamentOptions): Tournament {
  const base = {
    id: randomUUID(),
    name,
    createdAt: new Date().toISOString(),
    status: "active" as const,
    participantIds: seededIds,
  };
  if (options.anyOrder !== undefined && typeof options.anyOrder !== "boolean") {
    throw new BadRequestError("anyOrder must be true or false");
  }
  const kind = parseKind(options.kind);
  const formats = parseFormats(options.formats, kind);
  if (kind === "knockout") {
    if (options.anyOrder) throw new BadRequestError("anyOrder is for groups tournaments: a knockout's order follows from the bracket");
    return { ...base, kind: "knockout", ...(formats ? { formats } : {}), matches: buildKnockout(seededIds) };
  }
  const { groupCount, advancePerGroup } = parseGroupOptions(seededIds.length, options);
  const groups = drawGroups(seededIds, groupCount, secureRandom);
  const qualifiers = groupCount * advancePerGroup;
  return {
    ...base,
    kind: "groups",
    stage: "group",
    groups,
    advancePerGroup,
    ...(options.anyOrder ? { anyOrder: true as const } : {}),
    ...(formats ? { formats } : {}),
    matches: [
      ...groups.flatMap(roundRobinMatches),
      ...buildKnockout(Array<null>(qualifiers).fill(null), groupKnockoutOrder(groupCount, advancePerGroup)),
    ],
  };
}
