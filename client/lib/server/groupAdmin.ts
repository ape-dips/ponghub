import "server-only";

import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import type { UserRecord } from "@/lib/server/accounts/storage";
import { GroupRegistry, type GroupRecord } from "@/lib/server/groupRegistry";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/lib/server/errors";

// Who may manage a league (#264): its admins, and site admins in any league.
// The checks run in a fixed order: accounts toggle (404), session (401), same
// origin for writes (403), the league exists (404), the caller's role (403).

const isGroupAdmin = async (user: UserRecord, group: GroupRecord) =>
  user.memberships.some((m) => m.groupId === group.id && m.role === "admin") || (await isSiteAdmin(user));

export type GroupRequest = { user: UserRecord; group: GroupRecord; isAdmin: boolean };

/** The signed-in user and the league with id `leagueId` (#323), before any role check. */
export async function groupRequest(request: Request, leagueId: string): Promise<GroupRequest> {
  requireAccountsEnabled();
  const user = await currentUser(request);
  if (!user) throw new UnauthorizedError("Sign in to manage a league");
  if (request.method !== "GET" && request.method !== "HEAD") requireSameOrigin(request);
  const group = await new GroupRegistry().findById(leagueId);
  if (!group) throw new NotFoundError("League not found");
  return { user, group, isAdmin: await isGroupAdmin(user, group) };
}

/** As groupRequest(), for the league's admins and site admins only. */
export async function groupAdminRequest(request: Request, leagueId: string): Promise<GroupRequest> {
  const found = await groupRequest(request, leagueId);
  if (!found.isAdmin) throw new ForbiddenError("Only the league's admins can do that");
  return found;
}
