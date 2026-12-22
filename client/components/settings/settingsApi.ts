import { API_BASE_URL } from "@/lib/config";
import type { Player } from "@/lib/types";
import { readErrorMessage } from "@/lib/responseError";
import { readUser, type AccountMembership, type AccountUser } from "@/components/auth/accountApi";

/**
 * The browser side of the routes the settings pages use (#325). The session is
 * the HttpOnly cookie, sent by itself. Each call resolves with the result or
 * throws an Error carrying the server's reason, which the page shows where the
 * user acted (under the field, or in the row).
 */

/** Your account beyond the session: how you sign in, and where you're the only admin. */
export type AccountDetails = {
  user: AccountUser;
  signInMethods: ("password" | "google" | "microsoft" | "github")[];
  /** The connected GitHub account's login, null when GitHub didn't say (#392). */
  githubLogin: string | null;
  soleAdminOf: string[];
  /**
   * Until when this session may disconnect a sign-in method or delete an account
   * without a password (#438), or null: Better Auth wants a sign-in within the last day.
   */
  freshUntil: string | null;
};
export type LeagueRow = { id: string; name: string; members: number; createdAt: string | null };
export type CreatedLeague = { id: string; name: string; inviteCode: string; createdAt: string };
/** Nobody sees another person's email (#470), so neither of these has one. */
export type SiteAdminRow = { userId: string; name: string; fromEnv: boolean };
export type AccountOption = { id: string; name: string };
/**
 * `player` is the league's player linked to the account (#332), or null: whether it was made for
 * the account (changing player deletes it) and the name unlinking gives it back (#343).
 */
export type LeagueMember = {
  userId: string;
  name: string;
  role: "admin" | "member";
  player: { id: number; name: string; createdForAccount: boolean; nameBeforeLink: string | null } | null;
};
export type LeagueInvite = { inviteCode: string | null; sharedCode: boolean };

async function call<T>(method: string, path: string, fallback: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, fallback));
  if (response.status === 204) return undefined as T;
  return (await response.json().catch(() => ({}))) as T;
}

async function withUser(promise: Promise<unknown>): Promise<AccountUser> {
  const user = readUser(await promise);
  if (!user) throw new Error("Received an invalid response from the server");
  return user;
}

export async function fetchAccountDetails(): Promise<AccountDetails> {
  const body = await call<Partial<AccountDetails>>("GET", "/auth/me", "Could not load your account");
  const user = readUser(body);
  if (!user) throw new Error("Received an invalid response from the server");
  return {
    user,
    signInMethods: Array.isArray(body.signInMethods) ? body.signInMethods : [],
    githubLogin: typeof body.githubLogin === "string" ? body.githubLogin : null,
    soleAdminOf: Array.isArray(body.soleAdminOf) ? body.soleAdminOf : [],
    freshUntil: typeof body.freshUntil === "string" ? body.freshUntil : null,
  };
}

export const renameAccount = (name: string) => withUser(call("PATCH", "/auth/me", "Could not save your name", { name }));

/** Whether a session with this freshUntil is too old for Better Auth's fresh-session checks now (#438). */
export const signedInTooLongAgo = (freshUntil: string | null, now = Date.now()) => freshUntil !== null && Date.parse(freshUntil) <= now;

/** Why Better Auth refuses a session that's too old (#433, #438), in both the delete form and the sign-in methods. */
export const SIGNED_IN_TOO_LONG_AGO = "You signed in more than a day ago.";

/**
 * Better Auth found the session too old (SESSION_NOT_FRESH when disconnecting,
 * SESSION_EXPIRED when deleting): the page asks to sign in again (#438, #455).
 */
export class SessionNotFreshError extends Error {
  constructor() {
    super(SIGNED_IN_TOO_LONG_AGO);
  }
}

/** Our copy for Better Auth's refusals to delete the account (#433); a 409 is our own reason. */
const DELETE_REFUSALS: Record<string, string> = {
  INVALID_PASSWORD: "Wrong password",
};

/**
 * Deletes your account through Better Auth's deleteUser (#433): with the
 * password, or without one from a session signed in within the last day
 * (SessionNotFreshError otherwise, #455).
 */
export async function deleteAccount(password?: string): Promise<void> {
  const { authClient } = await import("@/components/auth/authClient");
  const { error } = await authClient.deleteUser(password ? { password } : {});
  if (!error) return;
  if (error.code === "SESSION_EXPIRED") throw new SessionNotFreshError();
  const refusal = error.code ? DELETE_REFUSALS[error.code] : undefined;
  if (refusal) throw new Error(refusal);
  if (error.status === 409 && error.message) throw new Error(error.message);
  throw new Error(error.status === 401 ? "You are signed out. Sign in again." : "Could not delete the account. Try again.");
}

export const leaveLeague = (leagueId: string, userId: string) =>
  call<void>("DELETE", `/leagues/${encodeURIComponent(leagueId)}/members/${encodeURIComponent(userId)}`, "Could not leave the league");

export async function joinLeague(code: string): Promise<AccountMembership> {
  const body = await call<{ league?: AccountMembership }>("POST", "/leagues/join", "Could not join the league", { code });
  if (!body.league) throw new Error("Received an invalid response from the server");
  return body.league;
}

export async function fetchLeagues(): Promise<LeagueRow[]> {
  return (await call<{ leagues?: LeagueRow[] }>("GET", "/leagues", "Could not load the leagues")).leagues ?? [];
}

export async function createLeague(name: string): Promise<CreatedLeague> {
  const body = await call<{ league?: CreatedLeague }>("POST", "/leagues", "Could not create the league", { name });
  if (!body.league) throw new Error("Received an invalid response from the server");
  return body.league;
}

export async function fetchSiteAdmins(): Promise<SiteAdminRow[]> {
  return (await call<{ siteAdmins?: SiteAdminRow[] }>("GET", "/admin/site-admins", "Could not load the site admins")).siteAdmins ?? [];
}

export const addSiteAdmin = (userId: string) => call<void>("POST", "/admin/site-admins", "Could not add the site admin", { userId });

export const removeSiteAdmin = (userId: string) =>
  call<void>("DELETE", `/admin/site-admins/${encodeURIComponent(userId)}`, "Could not remove the site admin");

/** Accounts whose name contains `query`, at most 20 (the server's cap). */
export async function fetchAccounts(query = ""): Promise<AccountOption[]> {
  const path = `/admin/accounts?q=${encodeURIComponent(query.trim())}`;
  return (await call<{ accounts?: AccountOption[] }>("GET", path, "Could not load the accounts")).accounts ?? [];
}

// One league's settings (#326), for its admins and site admins.
const leaguePath = (leagueId: string, rest = "") => `/leagues/${encodeURIComponent(leagueId)}${rest}`;

export async function renameLeague(leagueId: string, name: string): Promise<{ id: string; name: string }> {
  const body = await call<{ league?: { id: string; name: string } }>("PATCH", leaguePath(leagueId), "Could not rename the league", { name });
  if (!body.league) throw new Error("Received an invalid response from the server");
  return body.league;
}

export const deleteLeague = (leagueId: string, confirm: string) =>
  call<void>("DELETE", leaguePath(leagueId), "Could not delete the league", { confirm });

export async function fetchMembers(leagueId: string): Promise<LeagueMember[]> {
  return (await call<{ members?: LeagueMember[] }>("GET", leaguePath(leagueId, "/members"), "Could not load the members")).members ?? [];
}

export const setMemberRole = (leagueId: string, userId: string, role: LeagueMember["role"]) =>
  call<{ member: LeagueMember }>("PUT", leaguePath(leagueId, `/members/${encodeURIComponent(userId)}`), "Could not change the role", { role });

/** Links a member to one of the league's players (#332); the answer is the member with its player. */
export const linkMemberPlayer = (leagueId: string, userId: string, playerId: number) =>
  call<{ member: LeagueMember }>("PUT", leaguePath(leagueId, `/members/${encodeURIComponent(userId)}/player`), "Could not link the player", {
    playerId,
  });

/** Gives a member with no player a new one, named after the account (#332). */
export const createMemberPlayer = (leagueId: string, userId: string) =>
  call<{ member: LeagueMember }>("POST", leaguePath(leagueId, `/members/${encodeURIComponent(userId)}/player`), "Could not create the player");

/** Unlinks a member's player (#343): it gets its old name back and the member has none. */
export const unlinkMemberPlayer = (leagueId: string, userId: string) =>
  call<{ member: LeagueMember }>("DELETE", leaguePath(leagueId, `/members/${encodeURIComponent(userId)}/player`), "Could not unlink the player");

/** The league's players, hidden ones included (#332): the public league route. */
export const fetchLeaguePlayers = (leagueId: string) =>
  call<Player[]>("GET", `/league/${encodeURIComponent(leagueId)}/players`, "Could not load the players");

export const removeMember = (leagueId: string, userId: string) =>
  call<void>("DELETE", leaguePath(leagueId, `/members/${encodeURIComponent(userId)}`), "Could not remove the member");

export const fetchInvite = (leagueId: string) => call<LeagueInvite>("GET", leaguePath(leagueId, "/invite"), "Could not load the invite code");

export const rotateInvite = (leagueId: string) => call<LeagueInvite>("POST", leaguePath(leagueId, "/invite"), "Could not get a new code");
