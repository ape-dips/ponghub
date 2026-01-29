import { NextResponse } from "next/server";
import { createServices } from "@/lib/server/services/factory";
import { handleApiError } from "@/lib/server/http";

export async function GET() {
  try {
    const { achievementsService } = await createServices();
    return NextResponse.json(achievementsService.listAchievements());
  } catch (error) {
    return handleApiError(error);
  }
}
