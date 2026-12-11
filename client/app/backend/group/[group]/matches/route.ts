import { matchesRoute } from "@/lib/server/routes/matches";
import { slugScope } from "@/lib/server/routes/groupScope";

// The league of the group at the slug (#265), 404 while the accounts toggle is off. Same handlers as /backend/.
export const { GET, POST } = matchesRoute(slugScope);
