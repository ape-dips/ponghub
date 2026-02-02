import { NextResponse } from "next/server";
import { applyNoStore, handleApiError } from "@/lib/server/http";
import { requireAuthToken } from "@/lib/server/auth";
import { KvStorage } from "@/lib/server/storage";

export async function GET(request: Request) {
  try {
    requireAuthToken(request);
    const storage = new KvStorage();

    const [players, matches, seasons] = await Promise.all([
      storage.loadPlayers(),
      storage.loadMatches(),
      storage.loadSeasons(),
    ]);

    return applyNoStore(NextResponse.json({
      exportedAt: new Date().toISOString(),
      players,
      matches,
      seasons,
    }));
  } catch (error) {
    return handleApiError(error);
  }
}
