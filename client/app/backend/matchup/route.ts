import { createServices } from "@/lib/server/services/factory";
import { handleApiError, jsonError, jsonWithCache, getCacheHeadersForRequest } from "@/lib/server/http";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const playerOneId = url.searchParams.get("player_one");
    const playerTwoId = url.searchParams.get("player_two");

    if (!playerOneId || !playerTwoId) {
      return jsonError("Both player_one and player_two query params are required", 400);
    }

    const playerOne = Number(playerOneId);
    const playerTwo = Number(playerTwoId);
    if (!Number.isInteger(playerOne) || !Number.isInteger(playerTwo)) {
      return jsonError("Both player_one and player_two query params are required", 400);
    }

    const { matchController } = await createServices();
    const payload = matchController.matchupPreview(playerOne, playerTwo);
    const cacheOpts = getCacheHeadersForRequest(request);
    return jsonWithCache(payload, undefined, cacheOpts);
  } catch (error) {
    return handleApiError(error);
  }
}
