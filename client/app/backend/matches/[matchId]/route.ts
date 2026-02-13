import { NextResponse } from "next/server";
import { createServices } from "@/lib/server/services/factory";
import { applyNoStore, handleApiError, jsonError, jsonNoStore } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

export async function PUT(
  request: Request,
  { params }: { params: { matchId: string } | Promise<{ matchId: string }> },
) {
  try {
    requireAuthToken(request);
    const resolvedParams = await Promise.resolve(params);
    const matchId = Number(resolvedParams.matchId);
    if (!Number.isInteger(matchId)) {
      return jsonError("Match was not found", 404);
    }

    const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const { matchController, storage } = await createServices();
    const match = await matchController.updateMatch(matchId, payload);
    storage.clearRelatedCaches();
    return jsonNoStore(match, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { matchId: string } | Promise<{ matchId: string }> },
) {
  try {
    requireAuthToken(request);
    const resolvedParams = await Promise.resolve(params);
    const matchId = Number(resolvedParams.matchId);
    if (!Number.isInteger(matchId)) {
      return jsonError("Match was not found", 404);
    }

    const { matchController, storage } = await createServices();
    await matchController.deleteMatch(matchId);
    storage.clearRelatedCaches();
    return applyNoStore(new NextResponse(null, { status: 204 }));
  } catch (error) {
    return handleApiError(error);
  }
}
