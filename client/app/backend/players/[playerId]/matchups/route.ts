import { getServices } from "@/lib/server/services/factory";
import { handleApiError, jsonError, jsonWithCache, getCacheHeadersForRequest } from "@/lib/server/http";
import { isFeatureEnabled } from "@/lib/featureToggles";

export async function GET(
  request: Request,
  { params }: { params: { playerId: string } | Promise<{ playerId: string }> },
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const playerId = Number(resolvedParams.playerId);
    if (!Number.isInteger(playerId)) {
      return jsonError("Player not found", 404);
    }

    const { playerService, matchService } = await getServices();
    const matchups = playerService.getPlayerMatchups(playerId, matchService.getMatches());
    const matchTotalsEnabled = isFeatureEnabled("leaderboardMatchTotals");
    const payload = matchTotalsEnabled
      ? matchups
      : matchups.map((m) => ({
          opponentId: m.opponentId,
          opponentName: m.opponentName,
          winRate: m.winRate,
          lastPlayedAt: m.lastPlayedAt,
          lastMatchId: m.lastMatchId,
        }));
    const cacheOpts = getCacheHeadersForRequest(request);
    return jsonWithCache(payload, undefined, cacheOpts);
  } catch (error) {
    return handleApiError(error);
  }
}
