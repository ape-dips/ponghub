import { currentSeasonRoute } from "@/lib/server/routes/league";
import { legacyScope } from "@/lib/server/routes/scope";

// The legacy league. The handlers are shared with /backend/league/[league]/ (#265).
export const { GET } = currentSeasonRoute(legacyScope);
