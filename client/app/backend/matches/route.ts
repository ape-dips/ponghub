import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { requireRole } from "@/lib/server/accounts/permissions";
import { LEGACY_GROUP } from "@/lib/server/groups";

export async function GET() {
  try {
    const { matchService } = await getServices();
    return jsonNoStore(matchService.listMatches());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(request, LEGACY_GROUP, "match.record");
    const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const match = await withWriteLock(({ matchService }) => matchService.recordMatch(payload));
    return jsonNoStore(match, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
