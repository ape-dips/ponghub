import "server-only";

import { isFeatureEnabled } from "@/lib/featureToggles";
import { GoneError } from "@/lib/server/errors";
import { groupRef } from "@/lib/server/groups";
import type { RedisClient } from "@/lib/server/redis-client";

// After the legacy league moved to a normal league (scripts/move-legacy-league.mjs,
// #413), its old URLs lead to the new league (proxy.ts), its old routes answer
// 410 and the registry leaves it out (#414). The script's own record of the move
// says where it went. With the accounts toggle off (production until the rollout)
// the legacy league stays where it is and nothing is read, nor is Redis even
// loaded: the legacy routes and proxy.ts load what they did before.

/** The move's record (written by the script): `{ id, name, inviteCode, startedAt, finishedAt }`. */
export const LEGACY_MOVE_KEY = "groups:legacy-move";

type MoveRecord = { id?: unknown; finishedAt?: unknown };

/**
 * The id of the league the legacy league moved to, once the move has finished;
 * null before it, while it runs, or with the accounts toggle off. One Redis read
 * per call, never cached (CLAUDE.md, No caching).
 */
export async function legacyMovedTo(client?: RedisClient): Promise<string | null> {
  if (!isFeatureEnabled("accounts")) return null;
  const [{ UpstashRedisClient }, { envKey }] = await Promise.all([import("@/lib/server/redis-client"), import("@/lib/server/storage")]);
  const record = await (client ?? new UpstashRedisClient()).getValue<MoveRecord>(envKey(LEGACY_MOVE_KEY));
  if (!record || typeof record.id !== "string" || typeof record.finishedAt !== "string") return null;
  try {
    // A planted record can't point anywhere but a normal league's id.
    return groupRef(record.id).keyPrefix ? record.id : null;
  } catch {
    return null;
  }
}

/** Throws 410 Gone, naming the new league, once the legacy league has moved. */
export async function refuseIfLegacyMoved(): Promise<void> {
  const movedTo = await legacyMovedTo();
  if (movedTo) throw new GoneError(movedTo);
}
