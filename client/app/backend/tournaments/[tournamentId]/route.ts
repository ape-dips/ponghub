import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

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
