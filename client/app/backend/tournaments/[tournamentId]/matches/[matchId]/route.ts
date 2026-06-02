import { getServices, invalidateServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";
import type { RecordTournamentMatchRequest } from "@/lib/types";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string; matchId: string }> },
) {
  try {
    requireAuthToken(request);
    const { tournamentId, matchId } = await params;
    const payload = (await request.json().catch(() => ({}))) as Partial<RecordTournamentMatchRequest>;

    const winnerId = Number(payload.winnerId);
    const scores = payload.scores;
    const format = ["bo1", "bo3", "bo5"].includes(payload.format ?? "") ? payload.format! : "bo1";

    if (!Number.isFinite(winnerId) || winnerId <= 0) {
      return jsonNoStore({ error: "Valid winnerId is required" }, { status: 400 });
    }
    if (
      !Array.isArray(scores) ||
      scores.length === 0 ||
      !scores.every((g) => Array.isArray(g) && g.length === 2 && Number.isFinite(g[0]) && Number.isFinite(g[1]))
    ) {
      return jsonNoStore({ error: "Scores must be an array of [p1, p2] game pairs" }, { status: 400 });
    }

    const { tournamentService } = await getServices();
    const tournament = await tournamentService.recordMatchResult(
      tournamentId,
      matchId,
      winnerId,
      scores.map(([p1, p2]) => [Number(p1), Number(p2)] as [number, number]),
      format,
    );
    await invalidateServices();
    return jsonNoStore(tournament);
  } catch (error) {
    return handleApiError(error);
  }
}
