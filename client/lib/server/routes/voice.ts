import "server-only";

import { BadRequestError, HttpError, ServiceUnavailableError } from "@/lib/server/errors";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import type { GroupScope, HandlerContext } from "@/lib/server/routes/scope";
import { getServices } from "@/lib/server/services/factory";
import { speechConfig } from "@/lib/server/voice/config";
import { interpretTranscript, type Interpretation } from "@/lib/server/voice/interpret";
import { saveClip } from "@/lib/server/voice/saveClip";
import { transcribe } from "@/lib/server/voice/transcribe";

// The voice routes of one league (#301): /voice and /voice/interpret. Both only
// propose a match from that league's players; saving is POST /matches.

/** About a minute of 16 kHz mono WAV. A spoken result is a few seconds. */
const MAX_BYTES = 2 * 1024 * 1024;

/** About a minute of speech: room for several matches in one go. */
const MAX_LENGTH = 2000;

async function rosterOf(group: Awaited<ReturnType<GroupScope["read"]>>) {
  const { playerService } = await getServices(group);
  return playerService.listPlayers().map(({ id, name }) => ({ id, name }));
}

/**
 * POST /voice: a recorded sentence in (16 kHz mono WAV in the body), its
 * transcript and the proposed match out. Saves nothing.
 */
export function voiceRoute(scope: GroupScope) {
  return {
    async POST(request: Request, { params }: HandlerContext) {
      try {
        const group = await scope.write(request, await params, "match.record");
        const config = speechConfig();
        if (!config) throw new ServiceUnavailableError("Voice recording is not set up");

        const audio = await request.blob();
        if (audio.size === 0) throw new BadRequestError("The request has no audio");
        if (audio.size > MAX_BYTES) throw new HttpError(413, "The recording is too long");

        const players = await rosterOf(group);
        const transcript = await transcribe(config, audio, players.map((player) => player.name));
        const result: Interpretation = transcript
          ? await interpretTranscript(transcript, players)
          : { transcript, proposals: [], reason: "silence" };
        await saveClip(audio, result, players);
        return jsonNoStore(result);
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** POST /voice/interpret: reads a typed or already transcribed sentence into the proposed matches. Saves nothing. */
export function voiceInterpretRoute(scope: GroupScope) {
  return {
    async POST(request: Request, { params }: HandlerContext) {
      try {
        const group = await scope.write(request, await params, "match.record");
        const body = (await request.json().catch(() => ({}))) as { transcript?: unknown };
        const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
        if (!transcript) throw new BadRequestError("transcript must be a non-empty string");
        if (transcript.length > MAX_LENGTH) throw new BadRequestError(`transcript must be at most ${MAX_LENGTH} characters`);

        return jsonNoStore(await interpretTranscript(transcript, await rosterOf(group)));
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}
