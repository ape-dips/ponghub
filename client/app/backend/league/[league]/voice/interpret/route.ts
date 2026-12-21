import { leagueScope } from "@/lib/server/routes/leagueScope";
import { voiceInterpretRoute } from "@/lib/server/routes/voice";

// The league whose id is in the URL (#301), 404 while the accounts toggle is off. Same handler as /backend/voice/interpret.
export const { POST } = voiceInterpretRoute(leagueScope);
