import { playerMatchupsRoute } from "@/lib/server/routes/players";
import { leagueScope } from "@/lib/server/routes/leagueScope";

// The league whose id is in the URL (#265, #323), 404 while the accounts toggle is off. Same handlers as /backend/.
export const { GET } = playerMatchupsRoute(leagueScope);
