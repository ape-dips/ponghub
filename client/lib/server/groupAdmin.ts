import "server-only";

import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import type { UserRecord } from "@/lib/server/accounts/storage";
import { GroupRegistry, type GroupRecord } from "@/lib/server/groupRegistry";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/lib/server/errors";

// Who may manage a group (#264): its admins, and site admins in any group.
// The checks run in a fixed order: accounts toggle (404), session (401), same
// origin for writes (403), the group exists (404), the caller's role (403).

const isGroupAdmin = (user: UserRecord, group: GroupRecord) =>
  isSiteAdmin(user) || user.memberships.some((m) => m.groupId === group.id && m.role === "admin");

export type GroupRequest = { user: UserRecord; group: GroupRecord; isAdmin: boolean };

/** The signed-in user and the group at `slug`, before any role check. */
export async function groupRequest(request: Request, slug: string): Promise<GroupRequest> {
  requireAccountsEnabled();
  const user = await currentUser(request);
  if (!user) throw new UnauthorizedError("Sign in to manage a group");
  if (request.method !== "GET" && request.method !== "HEAD") requireSameOrigin(request);
  const group = await new GroupRegistry().findBySlug(slug);
  if (!group) throw new NotFoundError("Group not found");
  return { user, group, isAdmin: isGroupAdmin(user, group) };
}

/** As groupRequest(), for the group's admins and site admins only. */
export async function groupAdminRequest(request: Request, slug: string): Promise<GroupRequest> {
  const found = await groupRequest(request, slug);
  if (!found.isAdmin) throw new ForbiddenError("Only the group's admins can do that");
  return found;
}
