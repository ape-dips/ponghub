import { createServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore, jsonWithCache } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

export async function GET() {
  try {
    const { matchService } = await createServices();
    return jsonWithCache(matchService.listMatches());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireAuthToken(request);
    const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const { matchController } = await createServices();
    const match = await matchController.recordMatch(payload);
    return jsonNoStore(match, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
