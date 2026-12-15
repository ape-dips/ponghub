import { playerRoute } from "@/lib/server/routes/players";
import { legacyScope } from "@/lib/server/routes/scope";

// The legacy league. The handlers are shared with /backend/league/[league]/ (#265).
export const { PUT, DELETE } = playerRoute(legacyScope);
