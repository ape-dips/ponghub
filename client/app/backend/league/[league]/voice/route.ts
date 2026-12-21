import { leagueScope } from "@/lib/server/routes/leagueScope";
import { voiceRoute } from "@/lib/server/routes/voice";

// The league whose id is in the URL (#301), 404 while the accounts toggle is off. Same handler as /backend/voice.
export const { POST } = voiceRoute(leagueScope);
