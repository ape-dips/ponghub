import { getServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";

export async function GET() {
  try {
    const { seasonsService } = await getServices();
    return jsonNoStore(seasonsService.getActiveSeason());
  } catch (error) {
    return handleApiError(error);
  }
}
