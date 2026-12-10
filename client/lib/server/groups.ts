import "server-only";

/**
 * A group is its own league: its own players, matches, seasons and tournaments,
 * stored under its own key namespace with its own write lock (#257).
 */
export type GroupRef = {
  id: string;
  /** Put after the environment prefix (preview:, wt-<folder>:) on every key the group owns. */
  keyPrefix: string;
};

const LEGACY_GROUP_ID = "legacy";

/** The league that existed before groups. It keeps today's unprefixed keys, so its data never moves. */
export const LEGACY_GROUP: GroupRef = Object.freeze({ id: LEGACY_GROUP_ID, keyPrefix: "" });

// Lowercase letters, digits and inner dashes only: no ":" or "*", so an id can't reach another key.
const GROUP_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** The ref for a group id. Every group but the legacy one is namespaced as `g:<id>:`. */
export function groupRef(id: string): GroupRef {
  if (id === LEGACY_GROUP_ID) return LEGACY_GROUP;
  if (!GROUP_ID.test(id)) throw new Error(`Invalid group id: ${JSON.stringify(id)}`);
  return { id, keyPrefix: `g:${id}:` };
}
