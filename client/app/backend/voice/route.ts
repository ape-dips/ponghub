import { legacyScope } from "@/lib/server/routes/scope";
import { voiceRoute } from "@/lib/server/routes/voice";

// The legacy league. The handler is shared with /backend/league/[league]/voice (#301).
export const { POST } = voiceRoute(legacyScope);
