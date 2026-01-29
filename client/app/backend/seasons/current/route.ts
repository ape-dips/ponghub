import { NextResponse } from "next/server";
import { createServices } from "@/lib/server/services/factory";
import { handleApiError } from "@/lib/server/http";

export async function GET() {
  try {
    const { seasonsService } = await createServices();
    return NextResponse.json(seasonsService.getActiveSeason());
  } catch (error) {
    return handleApiError(error);
  }
}
