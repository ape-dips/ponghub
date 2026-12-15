import type { PlayerIdentity } from "./types";

// Players whose account left the league are hidden (#332): they stay in
// history, matches, head-to-heads and tournaments, so nobody's rating changes,
// but the Leaderboard, the player lists and the pickers leave them out.

/** The players to list or offer: every one that isn't hidden. */
export function listedPlayers<T extends { hidden?: boolean }>(players: T[]): T[] {
  return players.filter((player) => !player.hidden);
}

/**
 * `name`, or `name 2`, `name 3`… when another player has it (ignoring case), so
 * an account's player can always take the account's name. `exceptId` is the
 * player being renamed, whose own name doesn't count.
 */
export function freePlayerName(players: PlayerIdentity[], name: string, exceptId?: number): string {
  const taken = new Set(players.filter((p) => p.id !== exceptId).map((p) => p.name.toLowerCase()));
  const base = name.trim();
  let candidate = base;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${base} ${n}`;
  return candidate;
}
