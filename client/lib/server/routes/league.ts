import "server-only";

import { getServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { computeGlobalStats } from "@/lib/globalStats";
import type { GroupScope, HandlerContext } from "@/lib/server/routes/scope";

// The read-only league routes of one group (#265): /seasons, /seasons/current and /stats.

/** GET /seasons. */
export function seasonsRoute(scope: GroupScope) {
  return {
    async GET(_request: Request, { params }: HandlerContext) {
      try {
        const { seasonsService } = await getServices(await scope.read(await params));
        return jsonNoStore(seasonsService.listSeasons());
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** GET /seasons/current. */
export function currentSeasonRoute(scope: GroupScope) {
  return {
    async GET(_request: Request, { params }: HandlerContext) {
      try {
        const { seasonsService } = await getServices(await scope.read(await params));
        return jsonNoStore(seasonsService.getActiveSeason());
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** GET /stats: totals across the group's players and matches. */
export function statsRoute(scope: GroupScope) {
  return {
    async GET(_request: Request, { params }: HandlerContext) {
      try {
        const { playerService, matchService, seasonsService } = await getServices(await scope.read(await params));
        const players = playerService.listPlayers();
        const matches = matchService.listMatches();
        const mmrConfig = seasonsService.getMmrConfig();
        const stats = computeGlobalStats(players, matches, mmrConfig);
        return jsonNoStore(stats);
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}
