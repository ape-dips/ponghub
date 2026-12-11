import "server-only";

import { requireGroupRole } from "@/lib/server/accounts/permissions";
import { requireAccountsEnabled } from "@/lib/server/accounts/session";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { LEGACY_GROUP, LEGACY_SLUG, groupRef, type GroupRef } from "@/lib/server/groups";
import { NotFoundError } from "@/lib/server/errors";
import type { GroupScope } from "@/lib/server/routes/scope";

// /backend/group/[group]/... (#265): the league of the group whose slug is in the
// URL. The whole tree is 404 while the accounts toggle is off. Kept apart from
// legacyScope so the /backend/... routes load nothing they didn't before.

/** The group at `slug`: the legacy one for "office", else the registry's. 404 for any other. */
export async function groupBySlug(slug: string): Promise<GroupRef> {
  if (slug === LEGACY_SLUG) return LEGACY_GROUP;
  const record = await new GroupRegistry().findBySlug(slug);
  if (!record) throw new NotFoundError("Group not found");
  return groupRef(record.id);
}

export const slugScope: GroupScope = {
  read: async (params) => {
    requireAccountsEnabled();
    return groupBySlug(params.group);
  },
  // Toggle (404), credentials (401), the group (404), the role in it (403).
  write: async (request, params, action) => {
    requireAccountsEnabled();
    return (await requireGroupRole(request, () => groupBySlug(params.group), action)).group;
  },
};
