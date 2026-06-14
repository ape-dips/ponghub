import { getServices } from "@/lib/server/services/factory";
import { handleApiError, jsonWithCache, getCacheHeadersForRequest } from "@/lib/server/http";
import { computeGlobalStats } from "@/lib/globalStats";

export async function GET(request: Request) {
  try {
    const { playerService, matchService, seasonsService } = await getServices();
    const players = playerService.listPlayers();
    const matches = matchService.listMatches();
    const mmrConfig = seasonsService.getMmrConfig();
    const stats = computeGlobalStats(players, matches, mmrConfig);
    const cacheOpts = getCacheHeadersForRequest(request);
    return jsonWithCache(stats, undefined, cacheOpts);
  } catch (error) {
    return handleApiError(error);
  }
}
