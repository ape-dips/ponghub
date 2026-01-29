import { NextResponse } from "next/server";
import { createServices } from "@/lib/server/services/factory";
import { handleApiError } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";

export async function GET() {
  try {
    const { playerService } = await createServices();
    return NextResponse.json(playerService.listPlayers());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireAuthToken(request);
    const payload = (await request.json().catch(() => ({}))) as { name?: string };
    const name = payload.name;
    if (typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Name must be provided" }, { status: 400 });
    }

    const { playerService, matchService } = await createServices();
    const created = await playerService.createPlayer(name);
    await playerService.ensureProfiles(matchService.getMatches(), true);
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
