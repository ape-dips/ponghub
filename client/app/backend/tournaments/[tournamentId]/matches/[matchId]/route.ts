import { createServices } from "@/lib/server/services/factory";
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

    if (!Number.isFinite(winnerId) || winnerId <= 0) {
      return jsonNoStore({ error: "Valid winnerId is required" }, { status: 400 });
    }
    if (
      !Array.isArray(scores) ||
      scores.length !== 2 ||
      !Number.isFinite(scores[0]) ||
      !Number.isFinite(scores[1])
    ) {
      return jsonNoStore({ error: "Scores must be an array of two numbers" }, { status: 400 });
    }

    const { tournamentService, matchService } = await createServices();
    const tournament = await tournamentService.recordMatchResult(
      tournamentId,
      matchId,
      winnerId,
      [Number(scores[0]), Number(scores[1])],
      matchService,
    );
    return jsonNoStore(tournament);
  } catch (error) {
    return handleApiError(error);
  }
}
