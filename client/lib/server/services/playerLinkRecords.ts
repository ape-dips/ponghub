import { freePlayerName } from "@/lib/listedPlayers";
import { NotFoundError } from "@/lib/server/errors";
import type { PlayerRecord } from "@/lib/server/types";
import type { PlayerIdentity } from "@/lib/types";

// What linking a league's player to an account (#332), unlinking it (#343) and
// hiding it when the account leaves (#332) do to the player records, in place.
// PlayerService saves them when something changed.

/**
 * Links the player to an account: the account's name (numbered when taken), and
 * shown again. The name it had before its first link is kept for unlinking;
 * `rename` only follows a renamed account, so it keeps that name as it is.
 */
export function linkRecord(players: PlayerRecord[], playerId: number, name: string, rename: boolean): PlayerIdentity {
  const player = players.find((p) => p.id === playerId);
  if (!player) throw new NotFoundError("Player not found");
  if (!rename) player.nameBeforeLink ??= player.name;
  player.name = freePlayerName(players, name, playerId);
  delete player.hidden;
  return { id: player.id, name: player.name };
}

/** Gives the player back the name from before the link (numbered when taken), or keeps its name when there is none. False when it's gone. */
export function unlinkRecord(players: PlayerRecord[], playerId: number): boolean {
  const player = players.find((p) => p.id === playerId);
  if (!player) return false;
  if (player.nameBeforeLink !== undefined) player.name = freePlayerName(players, player.nameBeforeLink, playerId);
  delete player.nameBeforeLink;
  return true;
}

/** Hides the player. False when it's gone or hidden already. */
export function hideRecord(players: PlayerRecord[], playerId: number): boolean {
  const player = players.find((p) => p.id === playerId);
  if (!player || player.hidden) return false;
  player.hidden = true;
  return true;
}
