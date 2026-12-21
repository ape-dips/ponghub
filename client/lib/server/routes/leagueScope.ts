import "server-only";

import { requireGroupRole } from "@/lib/server/accounts/permissions";
import { requireAccountsEnabled } from "@/lib/server/accounts/session";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { LEGACY_GROUP, LEGACY_GROUP_ID, groupRef, type GroupRef } from "@/lib/server/groups";
import { NotFoundError } from "@/lib/server/errors";
import { refuseIfLegacyMoved } from "@/lib/server/legacyMove";
import type { GroupScope } from "@/lib/server/routes/scope";

// /backend/league/[league]/... (#265, #323): the league whose id is in the URL.
// The whole tree is 404 while the accounts toggle is off. Kept apart from
// legacyScope so the /backend/... routes load nothing they didn't before.

/** The league with id `leagueId`: the legacy one for "legacy" (410 once it has moved, #414), else the registry's. 404 for any other. */
export async function leagueById(leagueId: string): Promise<GroupRef> {
  if (leagueId === LEGACY_GROUP_ID) {
    await refuseIfLegacyMoved();
    return LEGACY_GROUP;
  }
  const record = await new GroupRegistry().findById(leagueId);
  if (!record) throw new NotFoundError("League not found");
  return groupRef(record.id);
}

export const leagueScope: GroupScope = {
  read: async (params) => {
    requireAccountsEnabled();
    return leagueById(params.league);
  },
  // Toggle (404), the moved legacy league (410), credentials (401), the league (404), the role in it (403).
  write: async (request, params, action) => {
    requireAccountsEnabled();
    // A moved legacy league answers 410 before anyone is asked to sign in, as at /backend/... .
    if (params.league === LEGACY_GROUP_ID) await refuseIfLegacyMoved();
    return (await requireGroupRole(request, () => leagueById(params.league), action)).group;
  },
};
