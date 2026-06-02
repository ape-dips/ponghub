import "server-only";

import { KvStorage } from "@/lib/server/storage";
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

let servicesPromise: Promise<Services> | null = null;

async function buildServices(): Promise<Services> {
  const storage = new KvStorage();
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

  await playerService.recalculateAndPersistStats(matchService.getMatches());

  return { storage, seasonsService, playerService, matchService, tournamentService };
}

export function getServices(): Promise<Services> {
  if (!servicesPromise) {
    servicesPromise = buildServices().catch((err) => {
      servicesPromise = null;
      throw err;
    });
  }
  return servicesPromise;
}

export async function invalidateServices(): Promise<void> {
  if (servicesPromise !== null) {
    try {
      const { storage } = await servicesPromise;
      storage.clearRelatedCaches();
    } catch {
      // Services failed to build; nothing to clear
    }
  }
  servicesPromise = null;
}
