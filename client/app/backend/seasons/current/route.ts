import { createServices } from "@/lib/server/services/factory";
import { handleApiError, jsonWithCache } from "@/lib/server/http";

export async function GET() {
  try {
    const { seasonsService } = await createServices();
    return jsonWithCache(seasonsService.getActiveSeason());
  } catch (error) {
    return handleApiError(error);
  }
}
