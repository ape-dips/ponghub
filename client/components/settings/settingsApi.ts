import { API_BASE_URL } from "@/lib/config";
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
  signInMethods: ("password" | "github")[];
  github: { login: string | null } | null;
  soleAdminOf: string[];
};
export type LeagueRow = { id: string; name: string; members: number; createdAt: string | null };
export type CreatedLeague = { id: string; name: string; inviteCode: string; createdAt: string };
export type SiteAdminRow = { userId: string; name: string; email: string | null; fromEnv: boolean };
export type AccountOption = { id: string; name: string; email: string | null };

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
    github: body.github ?? null,
    soleAdminOf: Array.isArray(body.soleAdminOf) ? body.soleAdminOf : [],
  };
}

/** The sign-in methods the server offers: GitHub only where it's set up. */
export async function fetchSignInOptions(): Promise<string[]> {
  const body = await call<{ methods?: unknown }>("GET", "/auth/status", "Could not load the sign-in methods");
  return Array.isArray(body.methods) ? body.methods.filter((m): m is string => typeof m === "string") : [];
}

export const renameAccount = (name: string) => withUser(call("PATCH", "/auth/me", "Could not save your name", { name }));

export const disconnectGitHub = () => withUser(call("DELETE", "/auth/github", "Could not disconnect GitHub"));

export const deleteAccount = (confirm: string) => call<void>("DELETE", "/auth/me", "Could not delete the account", { confirm });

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

/** Accounts whose name or email contains `query`, at most 20 (the server's cap). */
export async function fetchAccounts(query = ""): Promise<AccountOption[]> {
  const path = `/admin/accounts?q=${encodeURIComponent(query.trim())}`;
  return (await call<{ accounts?: AccountOption[] }>("GET", path, "Could not load the accounts")).accounts ?? [];
}
