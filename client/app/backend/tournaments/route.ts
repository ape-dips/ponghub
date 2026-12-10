import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";
import type { CreateTournamentRequest } from "@/lib/types";

export async function GET() {
  try {
    const { tournamentService } = await getServices();
    return jsonNoStore(tournamentService.listTournaments());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireAuthToken(request);
    const payload = (await request.json().catch(() => ({}))) as Partial<CreateTournamentRequest>;
    const tournament = await withWriteLock(({ tournamentService }) =>
      tournamentService.createTournament(
        String(payload.name ?? ""),
        Array.isArray(payload.participantIds) ? payload.participantIds.map(Number) : [],
        { kind: payload.kind, groupCount: payload.groupCount, advancePerGroup: payload.advancePerGroup, anyOrder: payload.anyOrder, formats: payload.formats },
      ),
    );
    return jsonNoStore(tournament, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
