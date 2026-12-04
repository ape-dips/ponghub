// The rules for a player's name, shared by creating and renaming (#136).
// Pure and client-importable.

export const MAX_PLAYER_NAME_LENGTH = 100;

/** Why `name` can't be a player's name, or null when it can. */
export function playerNameError(name: unknown): string | null {
  if (typeof name !== "string" || !name.trim()) return "Name must be provided";
  if (name.trim().length > MAX_PLAYER_NAME_LENGTH) return `Player name must be ${MAX_PLAYER_NAME_LENGTH} characters or less`;
  return null;
}
