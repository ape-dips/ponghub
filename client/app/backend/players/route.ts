import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { playerNameError } from "@/features/players/domain/playerName";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { requireRole } from "@/lib/server/accounts/permissions";
import { LEGACY_GROUP } from "@/lib/server/groups";

export async function GET() {
  try {
    const { playerService } = await getServices();
    return jsonNoStore(playerService.listPlayers());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(request, LEGACY_GROUP, "player.create");
    const payload = (await request.json().catch(() => ({}))) as { name?: string };
    const name = payload.name;
    const nameError = playerNameError(name);
    if (nameError || typeof name !== "string") {
      return jsonNoStore({ error: nameError }, { status: 400 });
    }

    const created = await withWriteLock(({ playerService }) => playerService.createPlayer(name));
    return jsonNoStore(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
