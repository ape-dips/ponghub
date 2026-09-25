import { getServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { computeGlobalStats } from "@/lib/globalStats";

export async function GET() {
  try {
    const { playerService, matchService, seasonsService } = await getServices();
    const players = playerService.listPlayers();
    const matches = matchService.listMatches();
    const mmrConfig = seasonsService.getMmrConfig();
    const stats = computeGlobalStats(players, matches, mmrConfig);
    return jsonNoStore(stats);
  } catch (error) {
    return handleApiError(error);
  }
}
