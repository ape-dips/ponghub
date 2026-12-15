import "server-only";

import { AccountStorage } from "@/lib/server/accounts/storage";

// Site admins (#257) can create leagues and act in any league. There are two kinds:
// - PONGHUB_SITE_ADMINS, comma-separated `user:<account id>` or
//   `github:<numeric GitHub id>` entries: always site admins, and the API can't
//   remove them. Email addresses are never accepted: email sign-up is
//   unverified, so anyone could sign up with an admin's email.
// - The ones made from the UI (#324), stored at auth:site-admins
//   (lib/server/accounts/siteAdminService.ts manages them).

const USER_ENTRY = /^user:[A-Za-z0-9-]{1,200}$/;
const GITHUB_ENTRY = /^github:\d{1,20}$/;

type SiteAdminCandidate = { id: string; githubId?: number | string | null };

/** The valid entries in `value`; anything else (emails, typos) is ignored. */
export function parseSiteAdmins(value: string | undefined): Set<string> {
  const entries = (value ?? "").split(",").map((entry) => entry.trim());
  return new Set(entries.filter((entry) => USER_ENTRY.test(entry) || GITHUB_ENTRY.test(entry)));
}

/** The PONGHUB_SITE_ADMINS entries that are this user. `githubId` arrives with GitHub sign-in (#268). */
export function envEntriesOf(user: SiteAdminCandidate): string[] {
  const entries = [`user:${user.id}`];
  if (user.githubId !== undefined && user.githubId !== null) entries.push(`github:${user.githubId}`);
  const admins = parseSiteAdmins(process.env.PONGHUB_SITE_ADMINS);
  return entries.filter((entry) => admins.has(entry));
}

/** Listed in PONGHUB_SITE_ADMINS: a site admin the API can't remove. */
export function isEnvSiteAdmin(user: SiteAdminCandidate): boolean {
  return envEntriesOf(user).length > 0;
}

/** In PONGHUB_SITE_ADMINS, or made a site admin from the UI (#324). */
export async function isSiteAdmin(user: SiteAdminCandidate, storage = new AccountStorage()): Promise<boolean> {
  if (isEnvSiteAdmin(user)) return true;
  return (await storage.storedSiteAdmins()).some((admin) => admin.userId === user.id);
}
