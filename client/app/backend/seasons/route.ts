import { getServices } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";

export async function GET() {
  try {
    const { seasonsService } = await getServices();
    return jsonNoStore(seasonsService.listSeasons());
  } catch (error) {
    return handleApiError(error);
  }
}
