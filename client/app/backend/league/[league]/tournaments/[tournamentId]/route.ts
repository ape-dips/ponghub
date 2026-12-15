import { tournamentRoute } from "@/lib/server/routes/tournaments";
import { leagueScope } from "@/lib/server/routes/leagueScope";

// The league whose id is in the URL (#265, #323), 404 while the accounts toggle is off. Same handlers as /backend/.
export const { GET, DELETE, PATCH } = tournamentRoute(leagueScope);
