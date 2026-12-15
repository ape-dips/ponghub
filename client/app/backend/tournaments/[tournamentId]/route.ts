import { tournamentRoute } from "@/lib/server/routes/tournaments";
import { legacyScope } from "@/lib/server/routes/scope";

// The legacy league. The handlers are shared with /backend/league/[league]/ (#265).
export const { GET, DELETE, PATCH } = tournamentRoute(legacyScope);
