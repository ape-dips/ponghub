import "server-only";

// Site admins (#257) can create groups and act in any group. They're listed in
// PONGHUB_SITE_ADMINS as comma-separated `user:<account id>` or
// `github:<numeric GitHub id>` entries. Email addresses are never accepted:
// email sign-up is unverified, so anyone could sign up with an admin's email.

const USER_ENTRY = /^user:[A-Za-z0-9-]{1,200}$/;
const GITHUB_ENTRY = /^github:\d{1,20}$/;

/** The valid entries in `value`; anything else (emails, typos) is ignored. */
export function parseSiteAdmins(value: string | undefined): Set<string> {
  const entries = (value ?? "").split(",").map((entry) => entry.trim());
  return new Set(entries.filter((entry) => USER_ENTRY.test(entry) || GITHUB_ENTRY.test(entry)));
}

/** `githubId` arrives with GitHub sign-in (#268). */
export function isSiteAdmin(user: { id: string; githubId?: number | string | null }): boolean {
  const admins = parseSiteAdmins(process.env.PONGHUB_SITE_ADMINS);
  if (admins.has(`user:${user.id}`)) return true;
  return user.githubId !== undefined && user.githubId !== null && admins.has(`github:${user.githubId}`);
}
