import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";
import type { UpdateTournamentRequest } from "@/lib/types";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const { tournamentId } = await params;
    const { tournamentService } = await getServices();
    return jsonNoStore(tournamentService.getTournament(tournamentId));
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
    await withWriteLock(({ tournamentService }) => tournamentService.deleteTournament(tournamentId));
    return jsonNoStore({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Changes a running tournament's series lengths: `{ formats }`, null for any length. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    requireAuthToken(request);
    const { tournamentId } = await params;
    const payload = (await request.json().catch(() => ({}))) as Partial<UpdateTournamentRequest>;
    if (!("formats" in payload)) {
      return jsonNoStore({ error: "formats is required: the series lengths, or null for any length" }, { status: 400 });
    }
    const tournament = await withWriteLock(({ tournamentService }) => tournamentService.setFormats(tournamentId, payload.formats));
    return jsonNoStore(tournament);
  } catch (error) {
    return handleApiError(error);
  }
}
