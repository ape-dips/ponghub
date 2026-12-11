import { NextResponse } from "next/server";
import { withWriteLock } from "@/lib/server/services/factory";
import { applyNoStore, handleApiError, jsonError, jsonNoStore } from "@/lib/server/http";
import { requireRole } from "@/lib/server/accounts/permissions";
import { LEGACY_GROUP } from "@/lib/server/groups";

export async function PUT(
  request: Request,
  { params }: { params: { matchId: string } | Promise<{ matchId: string }> },
) {
  try {
    await requireRole(request, LEGACY_GROUP, "match.update");
    const resolvedParams = await Promise.resolve(params);
    const matchId = Number(resolvedParams.matchId);
    if (!Number.isInteger(matchId)) {
      return jsonError("Match was not found", 404);
    }

    const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const match = await withWriteLock(({ matchService }) => matchService.updateMatch(matchId, payload));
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
    await requireRole(request, LEGACY_GROUP, "match.delete");
    const resolvedParams = await Promise.resolve(params);
    const matchId = Number(resolvedParams.matchId);
    if (!Number.isInteger(matchId)) {
      return jsonError("Match was not found", 404);
    }

    await withWriteLock(({ matchService }) => matchService.deleteMatch(matchId));
    return applyNoStore(new NextResponse(null, { status: 204 }));
  } catch (error) {
    return handleApiError(error);
  }
}
