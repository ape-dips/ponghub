// Groups through the API (#262): a site admin, creating groups, joining them.
import { vi } from "vitest";
import { browser, type AccountBody } from "./accounts";

export type Browser = ReturnType<typeof browser>;
export type CreatedGroup = { id: string; slug: string; name: string; inviteCode: string; createdAt: string };

export const MICHAEL = { email: "michael@dunder.test", password: "worlds best boss", name: "Michael" };

/** Signs up Michael and makes him a site admin through PONGHUB_SITE_ADMINS. */
export async function siteAdmin(): Promise<Browser> {
  const michael = browser({ ip: "203.0.113.10" });
  const res = await michael.signUp(MICHAEL);
  if (res.status !== 201) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${res.body.user!.id}`);
  return michael;
}

export async function createGroup(admin: Browser, body: { name?: string; slug?: string } = {}): Promise<CreatedGroup> {
  const res = await admin.post<{ group: CreatedGroup }>("/backend/groups", { name: "Scranton", slug: "scranton", ...body });
  if (res.status !== 201) throw new Error(`create group: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.group;
}

export const join = (who: Browser, code: unknown) =>
  who.post<AccountBody & { group?: unknown }>("/backend/groups/join", { code });

export async function memberships(who: Browser) {
  return (await who.session()).body.user?.memberships;
}

/** A new signed-in account, from its own IP unless given one. */
export async function signedUp(account: { email: string; name: string; inviteCode?: string }, ip = "203.0.113.30"): Promise<Browser> {
  const who = browser({ ip });
  const res = await who.signUp(account);
  if (res.status !== 201) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  return who;
}

export const userId = async (who: Browser) => (await who.session()).body.user!.id;

// The admin routes for one group (#264).
export type Member = { userId: string; name: string; email: string | null; role: "admin" | "member" };
type InviteBody = { inviteCode?: string | null; sharedCode?: boolean; error?: string };

export const invite = (who: Browser, slug: string) => who.get<InviteBody>(`/backend/groups/${slug}/invite`);
export const rotateInvite = (who: Browser, slug: string) => who.post<InviteBody>(`/backend/groups/${slug}/invite`);
export const members = (who: Browser, slug: string) => who.get<{ members?: Member[]; error?: string }>(`/backend/groups/${slug}/members`);
export const setRole = (who: Browser, slug: string, id: string, role: unknown) =>
  who.send<{ member?: Member; error?: string }>("PUT", `/backend/groups/${slug}/members/${id}`, { role });
export const removeMember = (who: Browser, slug: string, id: string) =>
  who.send<{ removed?: string; error?: string }>("DELETE", `/backend/groups/${slug}/members/${id}`);
