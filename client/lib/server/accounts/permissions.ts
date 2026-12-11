import "server-only";

import crypto from "node:crypto";
import { authEnabled, hasValidAuthToken, requireAuthToken, tokenSecret } from "@/lib/server/auth";
import { currentUser, requireSameOrigin } from "@/lib/server/accounts/session";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import type { GroupRole, UserRecord } from "@/lib/server/accounts/storage";
import { LEGACY_GROUP_ID, type GroupRef } from "@/lib/server/groups";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { ForbiddenError, UnauthorizedError } from "@/lib/server/errors";

// Who may change what (#257, #263). Every write route calls requireRole() first:
//   1. authenticate (401), 2. resolve the group (404, requireGroupRole),
//   3. authorize (403), then the route parses its body and takes the write lock.
// With the accounts toggle off it is exactly requireAuthToken(): the shared-code
// token or nothing, so production behaves as it did before accounts.

type Level = "member" | "admin" | "siteAdmin";

/** The least role each action needs in its group. Site admins may do anything anywhere. */
export const PERMISSIONS = {
  "match.record": "member",
  "match.update": "member",
  "tournamentMatch.record": "member",
  "match.delete": "admin",
  "player.create": "admin",
  "player.update": "admin",
  "player.delete": "admin",
  "tournament.create": "admin",
  "tournament.update": "admin",
  "tournament.delete": "admin",
  "admin.export": "siteAdmin",
} as const satisfies Record<string, Level>;

export type Action = keyof typeof PERMISSIONS;

export type Principal =
  /** Auth isn't configured (no PONGHUB_SHARED_SECRET or PONGHUB_AUTH_SECRET): anyone may write, as before accounts. */
  | { kind: "open" }
  /** A token from the shared code (POST /backend/auth/login). Acts as an admin of the legacy group until #270. */
  | { kind: "sharedCode" }
  /** PONGHUB_BACKUP_TOKEN: the nightly backup, for the export only. */
  | { kind: "backup" }
  | { kind: "user"; user: UserRecord; role: GroupRole | null; siteAdmin: boolean };

// The shared code is an admin of the legacy group, plus the export: the nightly
// backup logs in with it until PONGHUB_BACKUP_TOKEN is set everywhere (#270 retires both).
const SHARED_CODE_EXTRAS: ReadonlySet<Action> = new Set(["admin.export"]);

// A shorter value is ignored rather than trusted: it could be guessed.
const MIN_BACKUP_TOKEN_LENGTH = 32;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const digest = (value: string) => crypto.createHash("sha256").update(value).digest();

/** Whether the request carries PONGHUB_BACKUP_TOKEN as `Authorization: Bearer`, compared in constant time. */
function isBackupToken(request: Request): boolean {
  const expected = (process.env.PONGHUB_BACKUP_TOKEN ?? "").trim();
  if (expected.length < MIN_BACKUP_TOKEN_LENGTH) return false;
  const [scheme, value] = (request.headers.get("authorization") ?? "").split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !value) return false;
  return crypto.timingSafeEqual(digest(value.trim()), digest(expected));
}

const RANK: Record<Level, number> = { member: 1, admin: 2, siteAdmin: 3 };

function refuse(needed: Level): never {
  if (needed === "member") throw new ForbiddenError("Only members of this group can do that");
  if (needed === "admin") throw new ForbiddenError("Only group admins can do that");
  throw new ForbiddenError("Only site admins can do that");
}

/**
 * Checks the caller may do `action` in `group`, and returns who they are.
 * 401 without valid credentials, 403 with the wrong role or, for a session
 * cookie on an unsafe method, from another site.
 */
export async function requireRole(request: Request, group: GroupRef, action: Action): Promise<Principal> {
  return (await requireGroupRole(request, async () => group, action)).principal;
}

/** Finds the group a request is about: a fixed one, or the slug in the URL (#265). Throws 404 when there is none. */
export type GroupResolver = () => Promise<GroupRef>;

/**
 * As requireRole(), for a group found from the request: authenticates first
 * (401), then resolves the group (404, so nobody learns which groups exist
 * without credentials), then authorizes in that group (403).
 */
export async function requireGroupRole(
  request: Request,
  resolve: GroupResolver,
  action: Action,
): Promise<{ principal: Principal; group: GroupRef }> {
  // The backup token works whatever the toggle: it only adds a way to read the export.
  if (action === "admin.export" && isBackupToken(request)) return { principal: { kind: "backup" }, group: await resolve() };

  // With the toggle off, or with no secret to sign sessions, there are no accounts:
  // the shared-code token or nothing, exactly as before accounts. Writes are open
  // only when no shared code is set either (#287: this used to open them whenever
  // PONGHUB_AUTH_SECRET was unset, shared code or not).
  if (!isFeatureEnabled("accounts") || !tokenSecret()) {
    requireAuthToken(request);
    return { principal: authEnabled() ? { kind: "sharedCode" } : { kind: "open" }, group: await resolve() };
  }

  const needed = PERMISSIONS[action];
  if (authEnabled() && hasValidAuthToken(request)) {
    const group = await resolve();
    const allowed = group.id === LEGACY_GROUP_ID && (needed !== "siteAdmin" || SHARED_CODE_EXTRAS.has(action));
    if (!allowed) refuse(needed);
    return { principal: { kind: "sharedCode" }, group };
  }

  const user = await currentUser(request);
  if (!user) throw new UnauthorizedError("Unauthorized");
  // A header token can't be sent by another site; a cookie can.
  if (!SAFE_METHODS.has(request.method)) requireSameOrigin(request);

  const group = await resolve();
  const siteAdmin = isSiteAdmin(user);
  const role = user.memberships.find((m) => m.groupId === group.id)?.role ?? null;
  const level: Level | null = siteAdmin ? "siteAdmin" : role;
  if (!level || RANK[level] < RANK[needed]) refuse(needed);
  return { principal: { kind: "user", user, role, siteAdmin }, group };
}
