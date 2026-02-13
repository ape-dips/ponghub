import { createServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore, jsonWithCache, getCacheHeadersForRequest } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

export async function GET(request: Request) {
  try {
    const { matchService } = await createServices();
    const cacheOpts = getCacheHeadersForRequest(request);
    return jsonWithCache(matchService.listMatches(), undefined, cacheOpts);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireAuthToken(request);
    const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const { matchController, storage } = await createServices();
    const match = await matchController.recordMatch(payload);
    storage.clearRelatedCaches();
    return jsonNoStore(match, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
