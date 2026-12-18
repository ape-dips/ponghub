import "server-only";

import { AccountStorage, type UserRecord } from "@/lib/server/accounts/storage";

// Site admins (#257) can create leagues and act in any league. There are two kinds:
// - PONGHUB_SITE_ADMINS, comma-separated `user:<account id>` or
//   `github:<numeric GitHub id>` entries: always site admins, and the API can't
//   remove them. A GitHub id is looked up in Better Auth's account table (#359):
//   the account that signs in with that GitHub account. Email addresses are never
//   accepted: an email isn't an identity we can trust for this.
// - The ones made from the UI (#324), stored at auth:site-admins
//   (lib/server/accounts/siteAdminService.ts manages them).

const USER_ENTRY = /^user:[A-Za-z0-9-]{1,200}$/;
const GITHUB_ENTRY = /^github:\d{1,20}$/;

type SiteAdminCandidate = Pick<UserRecord, "id" | "betterAuth">;

/** The valid entries in `value`; anything else (emails, typos) is ignored. */
export function parseSiteAdmins(value: string | undefined): Set<string> {
  const entries = (value ?? "").split(",").map((entry) => entry.trim());
  return new Set(entries.filter((entry) => USER_ENTRY.test(entry) || GITHUB_ENTRY.test(entry)));
}

/**
 * The PONGHUB_SITE_ADMINS entries that are this user. Better Auth is asked for
 * the user's GitHub id only when the env lists a GitHub id.
 */
export async function envEntriesOf(user: SiteAdminCandidate, storage = new AccountStorage()): Promise<string[]> {
  const admins = parseSiteAdmins(process.env.PONGHUB_SITE_ADMINS);
  const entries = [`user:${user.id}`];
  if ([...admins].some((entry) => entry.startsWith("github:"))) {
    const accounts = await storage.authAccounts(user);
    for (const account of accounts) if (account.providerId === "github") entries.push(`github:${account.accountId}`);
  }
  return entries.filter((entry) => admins.has(entry));
}

/** Listed in PONGHUB_SITE_ADMINS: a site admin the API can't remove. */
export async function isEnvSiteAdmin(user: SiteAdminCandidate, storage = new AccountStorage()): Promise<boolean> {
  return (await envEntriesOf(user, storage)).length > 0;
}

/** In PONGHUB_SITE_ADMINS, or made a site admin from the UI (#324). */
export async function isSiteAdmin(user: SiteAdminCandidate, storage = new AccountStorage()): Promise<boolean> {
  if (await isEnvSiteAdmin(user, storage)) return true;
  return (await storage.storedSiteAdmins()).some((admin) => admin.userId === user.id);
}
