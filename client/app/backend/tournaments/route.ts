import { getServices, invalidateServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore, getCacheHeadersForRequest, jsonWithCache } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";
import type { CreateTournamentRequest } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const { tournamentService } = await getServices();
    const cacheOpts = getCacheHeadersForRequest(request);
    return jsonWithCache(tournamentService.listTournaments(), undefined, cacheOpts);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireAuthToken(request);
    const payload = (await request.json().catch(() => ({}))) as Partial<CreateTournamentRequest>;
    const { tournamentService } = await getServices();
    const tournament = await tournamentService.createTournament(
      String(payload.name ?? ""),
      Array.isArray(payload.participantIds) ? payload.participantIds.map(Number) : [],
    );
    await invalidateServices();
    return jsonNoStore(tournament, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
