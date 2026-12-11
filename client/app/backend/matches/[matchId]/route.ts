import { matchRoute } from "@/lib/server/routes/matches";
import { legacyScope } from "@/lib/server/routes/scope";

// The legacy group's league. The handlers are shared with /backend/group/[group]/ (#265).
export const { PUT, DELETE } = matchRoute(legacyScope);
