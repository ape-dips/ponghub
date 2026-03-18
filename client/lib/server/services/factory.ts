import "server-only";

import { KvStorage } from "@/lib/server/storage";
import { SeasonsService } from "@/lib/server/services/seasons";
import { PlayerService } from "@/lib/server/services/players";
import { MatchService } from "@/lib/server/services/matches";
import { MatchController } from "@/lib/server/controllers/matches";
import { TournamentService } from "@/lib/server/services/tournaments";

export async function createServices() {
  const storage = new KvStorage();
  const seasonsService = await SeasonsService.create(storage);
  const playerService = await PlayerService.create(storage, seasonsService);
  const matchService = await MatchService.create(storage, playerService);
  const matchController = new MatchController(matchService, playerService);
  const tournamentService = await TournamentService.create(storage, playerService, seasonsService);

  await playerService.ensureProfiles(matchService.getMatches(), true);

  return {
    storage,
    seasonsService,
    playerService,
    matchService,
    matchController,
    tournamentService,
  };
}
