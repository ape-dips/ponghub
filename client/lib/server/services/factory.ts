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
  const playerService = await PlayerService.create(storage, seasonsService);
  const matchService = await MatchService.create(storage, playerService);
  const tournamentService = await TournamentService.create(storage, playerService, seasonsService, matchService);

  await playerService.persistStats(playerService.recalculateStats(matchService.getMatches()));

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
