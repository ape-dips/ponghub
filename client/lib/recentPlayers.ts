import type { Match } from "@/lib/types";

// Who played lately, so the record-match pickers can list them first.
// Pure and client-importable.

const DEFAULT_LIMIT = 5;

const newestFirst = (matches: Match[]) =>
  matches.toSorted((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));

const firstUnique = (ids: Iterable<number>, limit: number) => {
  const seen: number[] = [];
  for (const id of ids) {
    if (!seen.includes(id)) seen.push(id);
    if (seen.length >= limit) break;
  }
  return seen;
};

/** Player ids by their latest match, newest first, each once. */
export function recentPlayers(matches: Match[], limit = DEFAULT_LIMIT): number[] {
  return firstUnique(newestFirst(matches).flatMap((match) => match.playerIds), limit);
}

/** The opponents of `playerId` by their latest meeting, newest first, each once. */
export function recentOpponents(matches: Match[], playerId: number, limit = DEFAULT_LIMIT): number[] {
  const opponents = newestFirst(matches)
    .filter((match) => match.playerIds.includes(playerId))
    .map((match) => (match.playerIds[0] === playerId ? match.playerIds[1] : match.playerIds[0]));
  return firstUnique(opponents, limit);
}
