// Leagues through the API (#262, #323): a site admin, creating leagues, joining them.
import { vi } from "vitest";
import { browser, type AccountBody } from "./accounts";
import { testPassword } from "../../fixtures/passwords";

export type Browser = ReturnType<typeof browser>;
export type CreatedLeague = { id: string; name: string; inviteCode: string; createdAt: string };

export const LARS = { email: "lars@nordlys.test", password: testPassword(), name: "Lars" };

/** Signs up Lars and makes him a site admin through PONGHUB_SITE_ADMINS. */
export async function siteAdmin(): Promise<Browser> {
  const lars = browser({ ip: "203.0.113.10" });
  const res = await lars.signUp(LARS);
  if (res.status !== 200 || !res.body.user) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${res.body.user!.id}`);
  return lars;
}

export async function createLeague(admin: Browser, body: { name?: string } = {}): Promise<CreatedLeague> {
  const res = await admin.post<{ league: CreatedLeague }>("/backend/leagues", { name: "Harstad", ...body });
  if (res.status !== 201) throw new Error(`create league: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.league;
}

export const join = (who: Browser, code: unknown) =>
  who.post<AccountBody & { league?: unknown }>("/backend/leagues/join", { code });

export async function memberships(who: Browser) {
  return (await who.session()).body.user?.memberships;
}

/** A new signed-in account, from its own IP unless given one. */
export async function signedUp(account: { email: string; name: string; inviteCode?: string }, ip = "203.0.113.30"): Promise<Browser> {
  const who = browser({ ip });
  const res = await who.signUp(account);
  if (res.status !== 200 || !res.body.user) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  return who;
}

export const userId = async (who: Browser) => (await who.session()).body.user!.id;

// The admin routes for one league (#264), by its id (#323).
export type Member = { userId: string; name: string; email: string | null; role: "admin" | "member"; player: MemberPlayer | null };
/** A member's player (#332, #343): made for the account (at join or by Create player), or an older player with the name it had before the link. */
export type MemberPlayer = { id: number; name: string; createdForAccount: boolean; nameBeforeLink: string | null };
type InviteBody = { inviteCode?: string | null; sharedCode?: boolean; error?: string };

export const invite = (who: Browser, leagueId: string) => who.get<InviteBody>(`/backend/leagues/${leagueId}/invite`);
export const rotateInvite = (who: Browser, leagueId: string) => who.post<InviteBody>(`/backend/leagues/${leagueId}/invite`);
export const members = (who: Browser, leagueId: string) => who.get<{ members?: Member[]; error?: string }>(`/backend/leagues/${leagueId}/members`);
export const setRole = (who: Browser, leagueId: string, id: string, role: unknown) =>
  who.send<{ member?: Member; error?: string }>("PUT", `/backend/leagues/${leagueId}/members/${id}`, { role });
/** Links a member to one of the league's players (#332). */
export const linkPlayer = (who: Browser, leagueId: string, id: string, playerId: unknown) =>
  who.send<{ member?: Member; error?: string }>("PUT", `/backend/leagues/${leagueId}/members/${id}/player`, { playerId });
/** Gives a member with no player a new one, named after the account (#332). */
export const createPlayer = (who: Browser, leagueId: string, id: string) =>
  who.send<{ member?: Member; error?: string }>("POST", `/backend/leagues/${leagueId}/members/${id}/player`);
/** Unlinks a member's player (#343): it gets its name from before the link back. */
export const unlinkPlayer = (who: Browser, leagueId: string, id: string) =>
  who.send<{ member?: Member; error?: string }>("DELETE", `/backend/leagues/${leagueId}/members/${id}/player`);
export const removeMember = (who: Browser, leagueId: string, id: string) =>
  who.send<{ removed?: string; error?: string }>("DELETE", `/backend/leagues/${leagueId}/members/${id}`);

// A league itself (#326): rename it (its admins and site admins), delete it (site admins).
type LeagueBody = { league?: { id: string; name: string }; error?: string };
export const renameLeague = (who: Browser, leagueId: string, name: unknown) =>
  who.send<LeagueBody>("PATCH", `/backend/leagues/${leagueId}`, { name });
export const deleteLeague = (who: Browser, leagueId: string, confirm: unknown) =>
  who.send<{ error?: string }>("DELETE", `/backend/leagues/${leagueId}`, { confirm });
