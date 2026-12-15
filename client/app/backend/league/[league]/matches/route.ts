import { matchesRoute } from "@/lib/server/routes/matches";
import { leagueScope } from "@/lib/server/routes/leagueScope";

// The league whose id is in the URL (#265, #323), 404 while the accounts toggle is off. Same handlers as /backend/.
export const { GET, POST } = matchesRoute(leagueScope);
