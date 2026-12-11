import { currentSeasonRoute } from "@/lib/server/routes/league";
import { legacyScope } from "@/lib/server/routes/scope";

// The legacy group's league. The handlers are shared with /backend/group/[group]/ (#265).
export const { GET } = currentSeasonRoute(legacyScope);
