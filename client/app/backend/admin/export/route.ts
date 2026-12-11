import { NextResponse } from "next/server";
import { applyNoStore, handleApiError } from "@/lib/server/http";
import { requireRole } from "@/lib/server/accounts/permissions";
import { LEGACY_GROUP } from "@/lib/server/groups";
import { KvStorage } from "@/lib/server/storage";

// The legacy group's data, for the nightly backup (kv-backup.yml). Site admins,
// the shared-code token, or PONGHUB_BACKUP_TOKEN as a Bearer token.
export async function GET(request: Request) {
  try {
    await requireRole(request, LEGACY_GROUP, "admin.export");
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
