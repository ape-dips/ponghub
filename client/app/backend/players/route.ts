import { createServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore, jsonWithCache, getCacheHeadersForRequest } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

export async function GET(request: Request) {
  try {
    const { playerService } = await createServices();
    const cacheOpts = getCacheHeadersForRequest(request);
    return jsonWithCache(playerService.listPlayers(), undefined, cacheOpts);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireAuthToken(request);
    const payload = (await request.json().catch(() => ({}))) as { name?: string };
    const name = payload.name;
    if (typeof name !== "string" || !name.trim()) {
      return jsonNoStore({ error: "Name must be provided" }, { status: 400 });
    }

    const { playerService, matchService, storage } = await createServices();
    const created = await playerService.createPlayer(name);
    await playerService.ensureProfiles(matchService.getMatches(), true);
    storage.clearRelatedCaches();
    return jsonNoStore(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
