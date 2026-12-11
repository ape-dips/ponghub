import { playerMatchupsRoute } from "@/lib/server/routes/players";
import { legacyScope } from "@/lib/server/routes/scope";

// The legacy group's league. The handlers are shared with /backend/group/[group]/ (#265).
export const { GET } = playerMatchupsRoute(legacyScope);
