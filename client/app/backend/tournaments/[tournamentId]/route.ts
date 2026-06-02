import { getServices, invalidateServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore, getCacheHeadersForRequest, jsonWithCache } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const { tournamentId } = await params;
    const { tournamentService } = await getServices();
    const cacheOpts = getCacheHeadersForRequest(request);
    return jsonWithCache(tournamentService.getTournament(tournamentId), undefined, cacheOpts);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    requireAuthToken(request);
    const { tournamentId } = await params;
    const { tournamentService } = await getServices();
    await tournamentService.deleteTournament(tournamentId);
    await invalidateServices();
    return jsonNoStore({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
