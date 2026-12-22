import "server-only";

import { appendFile } from "node:fs/promises";
import { Resend } from "resend";
import { SOURCE_URL } from "@/components/shell/SiteFooter";
import { formatDateTime } from "@/lib/dates";

// Account emails (#352), sent through Resend's SDK
// (https://resend.com/docs/send-with-nextjs) from noreply@ponghub.no. Nobody
// reads that mailbox: replies bounce. Better Auth calls the two senders below
// from its sendVerificationEmail and sendResetPassword callbacks (#353), with
// the user and the link it made (and for the reset link, whether the account
// has a password to reset, #438).
//
// Without RESEND_API_KEY (local dev) the message is printed to the terminal
// instead, so you can open the link. Production refuses to do that: a link in
// the logs would let anyone who reads them take over the account. Integration
// tests answer Resend's API with tests/integration/harness/mail.ts. The e2e
// servers also set PONGHUB_MAIL_OUTBOX (tests only), a file each unsent email's
// recipient, subject and link is added to, so a test can open the link (#355).

export const MAIL_FROM = "PongHub <noreply@ponghub.no>";

export type Email = { subject: string; text: string; html: string };
type Recipient = { user: { email: string }; url: string };
/** The reset link's recipient, and whether their account has a password yet (#438). */
type ResetRecipient = Recipient & { hasPassword: boolean };
/** What the e2e outbox keeps of an email: one JSON line each. */
type OutboxEntry = { to: string; subject: string; url: string };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Plain text, and the same words as simple HTML. */
function email(subject: string, intro: string, url: string, action: string, outro: string): Email {
  const text = `${intro}\n\n${url}\n\n${outro}\n`;
  const href = escapeHtml(url);
  const html = [
    `<p>${escapeHtml(intro)}</p>`,
    `<p><a href="${href}">${escapeHtml(action)}</a></p>`,
    `<p>Or copy this link into your browser: ${href}</p>`,
    `<p>${escapeHtml(outro)}</p>`,
  ].join("\n");
  return { subject, text, html };
}

export function verificationEmail(url: string): Email {
  return email(
    "Verify your email for PongHub",
    "Open this link to verify your email and finish signing up for PongHub:",
    url,
    "Verify email",
    "If you did not sign up for PongHub, ignore this email.",
  );
}

export function resetPasswordEmail(url: string): Email {
  return email(
    "Reset your PongHub password",
    "Open this link to choose a new password for PongHub:",
    url,
    "Choose a new password",
    // Better Auth's resetPasswordTokenExpiresIn (betterAuth.ts).
    "The link works for 1 hour. If you did not ask for a new password, ignore this email. Your password stays the same.",
  );
}

/**
 * Better Auth's reset link also adds a password to an account that has none
 * (Settings > Profile's Add password, #361), so that email says so instead (#438).
 */
export function addPasswordEmail(url: string): Email {
  return email(
    "Add a password to your PongHub account",
    "Open this link to add a password to your PongHub account:",
    url,
    "Add a password",
    "The link works for 1 hour. If you did not ask for this, ignore this email. You can still sign in the way you do now.",
  );
}

/**
 * Told after the deletion went through (#472): no link, so its own layout.
 * `when` is the time it happened, in the league's time zone like every time text.
 */
export function accountDeletedEmail(when: Date): Email {
  const issues = `${SOURCE_URL}/issues`;
  const intro = `Your PongHub account was deleted on ${formatDateTime(when)}.`;
  const gone =
    "Your sign-in methods and sessions are gone, and the leagues you were in no longer list it. The matches you played stay in each league's history.";
  const ifNot = "If this was not you, open an issue on PongHub's GitHub page:";
  const outro = "Issues are public, so leave out private details.";
  return {
    subject: "Your PongHub account was deleted",
    text: `${intro}\n\n${gone}\n\n${ifNot} ${issues}\n${outro}\n`,
    html: [
      `<p>${escapeHtml(intro)}</p>`,
      `<p>${escapeHtml(gone)}</p>`,
      `<p>${escapeHtml(ifNot)} <a href="${escapeHtml(issues)}">${escapeHtml(issues)}</a></p>`,
      `<p>${escapeHtml(outro)}</p>`,
    ].join("\n"),
  };
}

async function send(to: string, message: Email, url: string): Promise<void> {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  if (!apiKey) {
    if (process.env.VERCEL_ENV === "production") {
      throw new Error("Could not send email: RESEND_API_KEY is not set");
    }
    console.info(`[mail] Not sent (no RESEND_API_KEY). To ${to}: ${message.subject}\n\n${message.text}`);
    const outbox = process.env.PONGHUB_MAIL_OUTBOX?.trim();
    if (outbox) {
      const entry: OutboxEntry = { to, subject: message.subject, url };
      await appendFile(outbox, `${JSON.stringify(entry)}\n`);
    }
    return;
  }
  // The SDK reports API errors in `error` rather than throwing.
  const { error } = await new Resend(apiKey).emails.send({ from: MAIL_FROM, to, ...message });
  if (error) throw new Error(`Could not send email: ${error.message}`);
}

/** For Better Auth's emailVerification.sendVerificationEmail. */
export function sendVerificationEmail({ user, url }: Recipient): Promise<void> {
  return send(user.email, verificationEmail(url), url);
}

/** For Better Auth's emailAndPassword.sendResetPassword: a new password, or a first one. */
export function sendResetPasswordEmail({ user, url, hasPassword }: ResetRecipient): Promise<void> {
  return send(user.email, hasPassword ? resetPasswordEmail(url) : addPasswordEmail(url), url);
}

/**
 * For Better Auth's user.deleteUser.afterDelete (#472): never throws, because
 * the account is gone either way. An account with no email (an old GitHub one) gets none.
 */
export async function sendAccountDeletedEmail(user: { email?: string | null }, when = new Date()): Promise<void> {
  const to = user.email?.trim();
  if (!to) return;
  try {
    await send(to, accountDeletedEmail(when), "");
  } catch (error) {
    console.error("Could not send the deleted-account email", error);
  }
}
