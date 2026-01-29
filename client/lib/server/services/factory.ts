import "server-only";

import { KvStorage } from "@/lib/server/storage";
import { AchievementsService } from "@/lib/server/services/achievements";
import { SeasonsService } from "@/lib/server/services/seasons";
import { PlayerService } from "@/lib/server/services/players";
import { MatchService } from "@/lib/server/services/matches";
import { MatchController } from "@/lib/server/controllers/matches";

export async function createServices() {
  const storage = new KvStorage();
  const achievementsService = await AchievementsService.create(storage);
  const seasonsService = await SeasonsService.create(storage);
  const playerService = await PlayerService.create(storage, achievementsService, seasonsService);
  const matchService = await MatchService.create(storage, playerService);
  const matchController = new MatchController(matchService, playerService);

  await playerService.ensureProfiles(matchService.getMatches(), true);

  return {
    storage,
    achievementsService,
    seasonsService,
    playerService,
    matchService,
    matchController,
  };
}
