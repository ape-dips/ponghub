import { legacyScope } from "@/lib/server/routes/scope";
import { voiceInterpretRoute } from "@/lib/server/routes/voice";

// The legacy league. The handler is shared with /backend/league/[league]/voice/interpret (#301).
export const { POST } = voiceInterpretRoute(legacyScope);
