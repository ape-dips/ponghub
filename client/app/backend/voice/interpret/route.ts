import { requireRole } from "@/lib/server/accounts/permissions";
import { BadRequestError } from "@/lib/server/errors";
import { LEGACY_GROUP } from "@/lib/server/groups";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { getServices } from "@/lib/server/services/factory";
import { interpretTranscript } from "@/lib/server/voice/interpret";

/** About a minute of speech: room for several matches in one go. */
const MAX_LENGTH = 2000;

/** Reads a typed or already transcribed sentence into the proposed matches. Saves nothing. */
export async function POST(request: Request) {
  try {
    await requireRole(request, LEGACY_GROUP, "match.record");
    const body = (await request.json().catch(() => ({}))) as { transcript?: unknown };
    const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
    if (!transcript) throw new BadRequestError("transcript must be a non-empty string");
    if (transcript.length > MAX_LENGTH) throw new BadRequestError(`transcript must be at most ${MAX_LENGTH} characters`);

    const { playerService } = await getServices(LEGACY_GROUP);
    const players = playerService.listPlayers().map(({ id, name }) => ({ id, name }));
    return jsonNoStore(await interpretTranscript(transcript, players));
  } catch (error) {
    return handleApiError(error);
  }
}
