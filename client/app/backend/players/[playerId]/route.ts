import { NextResponse } from "next/server";
import { createServices } from "@/lib/server/services/factory";
import { applyNoStore, handleApiError, jsonError, jsonNoStore } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

export async function PUT(
  request: Request,
  { params }: { params: { playerId: string } | Promise<{ playerId: string }> },
) {
  try {
    requireAuthToken(request);
    const resolvedParams = await Promise.resolve(params);
    const playerId = Number(resolvedParams.playerId);
    if (!Number.isInteger(playerId)) {
      return jsonError("Player not found", 404);
    }

    const payload = (await request.json().catch(() => ({}))) as { name?: string };
    const name = payload.name;
    if (typeof name !== "string" || !name.trim()) {
      return jsonError("Name must be provided", 400);
    }

    const { playerService, matchService, storage } = await createServices();
    const updated = await playerService.updatePlayer(playerId, name);
    await playerService.ensureProfiles(matchService.getMatches(), true);
    storage.clearRelatedCaches();
    return jsonNoStore(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { playerId: string } | Promise<{ playerId: string }> },
) {
  try {
    requireAuthToken(request);
    const resolvedParams = await Promise.resolve(params);
    const playerId = Number(resolvedParams.playerId);
    if (!Number.isInteger(playerId)) {
      return jsonError("Player not found", 404);
    }

    const { playerService, matchService, storage } = await createServices();
    if (matchService.getMatches().some((match) => match.players.includes(playerId))) {
      return jsonError("Cannot delete a player that has recorded matches", 409);
    }

    await playerService.deletePlayer(playerId);
    await playerService.ensureProfiles(matchService.getMatches(), true);
    storage.clearRelatedCaches();
    return applyNoStore(new NextResponse(null, { status: 204 }));
  } catch (error) {
    return handleApiError(error);
  }
}
