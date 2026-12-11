import { requireRole } from "@/lib/server/accounts/permissions";
import { BadRequestError, HttpError, NotFoundError } from "@/lib/server/errors";
import { LEGACY_GROUP } from "@/lib/server/groups";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { clipsDir, collectClip } from "@/lib/server/voice/collectClip";

/** The same cap as POST /backend/voice. */
const MAX_BYTES = 2 * 1024 * 1024;
/** A random id per reader, made by the page. Readers are anonymous: no name is asked for. */
const SESSION_ID = /^[a-z0-9]{4,12}$/;

/**
 * Local only: a reading from the clip collection page (/match/voice/collect),
 * 16 kHz mono WAV in the body; the reader's session id and the result they
 * were shown in the query. Kept for `pnpm voice:eval`; nothing is transcribed or recorded.
 */
export async function POST(request: Request) {
  try {
    await requireRole(request, LEGACY_GROUP, "match.record");
    const dir = clipsDir();
    if (!dir) throw new NotFoundError("Clip collection is off: set PONGHUB_VOICE_CLIPS_DIR");

    const query = new URL(request.url).searchParams;
    const session = query.get("session") ?? "";
    const expected = (query.get("expected") ?? "").trim().slice(0, 300);
    if (!SESSION_ID.test(session)) throw new BadRequestError("The request has no session id");
    if (!expected) throw new BadRequestError("The request has no expected result");

    const audio = await request.blob();
    if (audio.size === 0) throw new BadRequestError("The request has no audio");
    if (audio.size > MAX_BYTES) throw new HttpError(413, "The recording is too long");

    const file = await collectClip(dir, audio, { session, expected });
    return jsonNoStore({ file });
  } catch (error) {
    return handleApiError(error);
  }
}
