// Signed-in users with a role in the legacy league, for the
// role checks on writes (#263). HTTP only, except the role itself (seed.ts).
import { vi } from "vitest";
import { SHARED_SECRET } from "./api";
import { browser } from "./accounts";
import { setMembership } from "./seed";

export type Browser = ReturnType<typeof browser>;

async function signedUp(email: string, ip: string, inviteCode?: string): Promise<{ who: Browser; id: string }> {
  const who = browser({ ip });
  const res = await who.signUp({ email, inviteCode });
  if (res.status !== 200 || !res.body.user) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  return { who, id: res.body.user!.id };
}

/** Signed in, in no league. */
export const outsider = async () => (await signedUp("ola@nordlys.test", "203.0.113.31")).who;

/** A member of today's league, joined with its invite code (the shared code). */
export const legacyMember = async () => (await signedUp("nora@nordlys.test", "203.0.113.32", SHARED_SECRET)).who;

/** An admin of today's league. */
export async function legacyAdmin(): Promise<Browser> {
  const { who, id } = await signedUp("angela@nordlys.test", "203.0.113.33", SHARED_SECRET);
  setMembership(id, "legacy", "admin");
  return who;
}

/** A site admin (PONGHUB_SITE_ADMINS) in no league. */
export async function siteAdminOnly(): Promise<Browser> {
  const { who, id } = await signedUp("hilde@nordlys.test", "203.0.113.34");
  vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${id}`);
  return who;
}
