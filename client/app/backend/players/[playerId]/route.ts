import { NextResponse } from "next/server";
import { playerNameError } from "@/features/players/domain/playerName";
import { withWriteLock } from "@/lib/server/services/factory";
import { applyNoStore, handleApiError, jsonError, jsonNoStore } from "@/lib/server/http";
import { requireRole } from "@/lib/server/accounts/permissions";
import { LEGACY_GROUP } from "@/lib/server/groups";

export async function PUT(
  request: Request,
  { params }: { params: { playerId: string } | Promise<{ playerId: string }> },
) {
  try {
    await requireRole(request, LEGACY_GROUP, "player.update");
    const resolvedParams = await Promise.resolve(params);
    const playerId = Number(resolvedParams.playerId);
    if (!Number.isInteger(playerId)) {
      return jsonError("Player not found", 404);
    }

    const payload = (await request.json().catch(() => ({}))) as { name?: string };
    const name = payload.name;
    const nameError = playerNameError(name);
    if (nameError || typeof name !== "string") {
      return jsonError(nameError ?? "Name must be provided", 400);
    }

    const updated = await withWriteLock(({ playerService }) => playerService.updatePlayer(playerId, name));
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
    await requireRole(request, LEGACY_GROUP, "player.delete");
    const resolvedParams = await Promise.resolve(params);
    const playerId = Number(resolvedParams.playerId);
    if (!Number.isInteger(playerId)) {
      return jsonError("Player not found", 404);
    }

    await withWriteLock(({ playerService }) => playerService.deletePlayer(playerId));
    return applyNoStore(new NextResponse(null, { status: 204 }));
  } catch (error) {
    return handleApiError(error);
  }
}
