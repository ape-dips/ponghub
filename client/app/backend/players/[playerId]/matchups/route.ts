import { NextResponse } from "next/server";
import { createServices } from "@/lib/server/services/factory";
import { handleApiError, jsonError } from "@/lib/server/http";

export async function GET(
  _request: Request,
  { params }: { params: { playerId: string } | Promise<{ playerId: string }> },
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const playerId = Number(resolvedParams.playerId);
    if (!Number.isInteger(playerId)) {
      return jsonError("Player not found", 404);
    }

    const { playerService, matchService } = await createServices();
    const payload = playerService.getPlayerMatchups(playerId, matchService.getMatches());
    return NextResponse.json(payload);
  } catch (error) {
    return handleApiError(error);
  }
}
