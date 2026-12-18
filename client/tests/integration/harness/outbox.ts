// Account emails the app would print to the terminal (no RESEND_API_KEY, as in
// local dev): setup.ts keeps them here instead, so a test can open the link the
// way a user opens it from their inbox. Tests that check the email itself use
// fakeMail() (mail.ts), which sets RESEND_API_KEY and answers Resend's API.
export type KeptMail = { to: string; url: string };

export const outbox: KeptMail[] = [];

/** How many emails have been kept so far: pass it to linkSince() to read only newer ones. */
export const outboxSize = () => outbox.length;

/** The link in the newest email to `email` kept after the first `since`, or null. */
export function linkSince(since: number, email: string): string | null {
  const address = email.trim().toLowerCase();
  return outbox.slice(since).findLast((mail) => mail.to.toLowerCase() === address)?.url ?? null;
}
