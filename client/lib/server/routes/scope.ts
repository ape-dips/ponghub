import "server-only";

import { requireRole, type Action } from "@/lib/server/accounts/permissions";
import { LEGACY_GROUP, type GroupRef } from "@/lib/server/groups";
import { refuseIfLegacyMoved } from "@/lib/server/legacyMove";

// How a league route finds its group (#265). Every league route exists twice:
// at /backend/... for the legacy group (unchanged, whatever the accounts
// toggle) and at /backend/league/[league]/... for the league whose id is in the URL
// (404 while the toggle is off, leagueScope.ts). Both are built from one handler
// in lib/server/routes/<area>.ts, given a scope.

/** The dynamic segments of a route, as Next passes them. */
export type RouteParams = Record<string, string>;
export type HandlerContext = { params: Promise<RouteParams> };

export type GroupScope = {
  /** The group a read is about. Reads stay public. */
  read(params: RouteParams): Promise<GroupRef>;
  /** The group a write is about, once the caller may do `action` in it (401, 404, 403 in that order). */
  write(request: Request, params: RouteParams, action: Action): Promise<GroupRef>;
};

/**
 * /backend/...: the legacy group, exactly as before groups. Once it has moved
 * to a normal league (#413), 410 for reads and writes alike, before anything
 * else (#414); with the accounts toggle off that check reads nothing.
 */
export const legacyScope: GroupScope = {
  read: async () => {
    await refuseIfLegacyMoved();
    return LEGACY_GROUP;
  },
  write: async (request, _params, action) => {
    await refuseIfLegacyMoved();
    await requireRole(request, LEGACY_GROUP, action);
    return LEGACY_GROUP;
  },
};
