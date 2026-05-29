import { getServices } from "@/lib/server/services/factory";
import { handleApiError, jsonWithCache, getCacheHeadersForRequest } from "@/lib/server/http";

export async function GET(request: Request) {
  try {
    const { seasonsService } = await getServices();
    const cacheOpts = getCacheHeadersForRequest(request);
    return jsonWithCache(seasonsService.getActiveSeason(), undefined, cacheOpts);
  } catch (error) {
    return handleApiError(error);
  }
}
