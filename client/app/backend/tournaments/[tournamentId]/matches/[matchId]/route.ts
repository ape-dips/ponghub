import { tournamentMatchRoute } from "@/lib/server/routes/tournaments";
import { legacyScope } from "@/lib/server/routes/scope";

// The legacy league. The handlers are shared with /backend/league/[league]/ (#265).
export const { PUT } = tournamentMatchRoute(legacyScope);
