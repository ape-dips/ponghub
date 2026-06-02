import { getServices, invalidateServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore, jsonWithCache, getCacheHeadersForRequest } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

export async function GET(request: Request) {
  try {
    const { matchService } = await getServices();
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
    const { matchService } = await getServices();
    const match = await matchService.recordMatch(payload);
    await invalidateServices();
    return jsonNoStore(match, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
