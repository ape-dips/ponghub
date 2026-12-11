import { requireRole } from "@/lib/server/accounts/permissions";
import { BadRequestError, HttpError, ServiceUnavailableError } from "@/lib/server/errors";
import { LEGACY_GROUP } from "@/lib/server/groups";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { getServices } from "@/lib/server/services/factory";
import { speechConfig } from "@/lib/server/voice/config";
import { interpretTranscript, type Interpretation } from "@/lib/server/voice/interpret";
import { saveClip } from "@/lib/server/voice/saveClip";
import { transcribe } from "@/lib/server/voice/transcribe";

/** About a minute of 16 kHz mono WAV. A spoken result is a few seconds. */
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * A recorded sentence in (16 kHz mono WAV in the body), its transcript and
 * the proposed match out. Saves nothing: the tablet shows the proposal and
 * records it through POST /backend/matches.
 */
export async function POST(request: Request) {
  try {
    await requireRole(request, LEGACY_GROUP, "match.record");
    const config = speechConfig();
    if (!config) throw new ServiceUnavailableError("Voice recording is not set up");

    const audio = await request.blob();
    if (audio.size === 0) throw new BadRequestError("The request has no audio");
    if (audio.size > MAX_BYTES) throw new HttpError(413, "The recording is too long");

    const { playerService } = await getServices(LEGACY_GROUP);
    const players = playerService.listPlayers().map(({ id, name }) => ({ id, name }));
    const transcript = await transcribe(config, audio, players.map((player) => player.name));
    const result: Interpretation = transcript
      ? await interpretTranscript(transcript, players)
      : { transcript, proposals: [], reason: "silence" };
    await saveClip(audio, result, players);
    return jsonNoStore(result);
  } catch (error) {
    return handleApiError(error);
  }
}
