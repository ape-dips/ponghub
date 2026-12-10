import "server-only";

import { KvStorage } from "@/lib/server/storage";
import { LEGACY_GROUP, type GroupRef } from "@/lib/server/groups";
import { SeasonsService } from "@/lib/server/services/seasons";
import { PlayerService } from "@/lib/server/services/players";
import { MatchService } from "@/lib/server/services/matches";
import { TournamentService } from "@/lib/server/services/tournaments";

export type Services = {
  storage: KvStorage;
  seasonsService: SeasonsService;
  playerService: PlayerService;
  matchService: MatchService;
  tournamentService: TournamentService;
};

// Deliberately uncached: every call reads the current state from Redis.
// Read-only: saving through these services throws. Writes use withWriteLock().
// Services only ever see one group's data: the legacy group until routes pass theirs (#257).
export async function getServices(group: GroupRef = LEGACY_GROUP): Promise<Services> {
  return buildServices(new KvStorage(undefined, { namespace: group.keyPrefix }));
}

/**
 * Runs a write with services loaded while holding the write lock, so the
 * whole load-change-save can't interleave with another write and lose it.
 * Do request parsing and auth before calling this, to keep the lock short.
 * The lock is the group's own, so writes to different groups don't wait for each other.
 */
export async function withWriteLock<T>(
  write: (services: Services) => Promise<T>,
  group: GroupRef = LEGACY_GROUP,
): Promise<T> {
  const storage = new KvStorage(undefined, { namespace: group.keyPrefix });
  return storage.withWriteLock(async () => write(await buildServices(storage)));
}

async function buildServices(storage: KvStorage): Promise<Services> {
  const seasonsService = await SeasonsService.create(storage);

  // Forward ref: PlayerService is constructed before MatchService, but needs to call
  // matchService.getMatches() from its lifecycle methods. The ref is set immediately
  // after MatchService is created; lifecycle methods are only called from route handlers,
  // never during initialization.
  let getMatches: (() => ReturnType<MatchService["getMatches"]>) | null = null;
  const playerService = await PlayerService.create(storage, seasonsService, () => {
    if (!getMatches) throw new Error("MatchService not yet initialized");
    return getMatches();
  });
  const matchService = await MatchService.create(storage, playerService);
  getMatches = () => matchService.getMatches();

  const tournamentService = await TournamentService.create(storage, playerService, seasonsService, matchService);

  return { storage, seasonsService, playerService, matchService, tournamentService };
}
