import { readFile } from "node:fs/promises";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect } from "../support/fixtures";
import { E2E_MAIL_OUTBOX } from "../../../scripts/worktree-env.mjs";

// Email accounts on Better Auth (#355). Creating one sends a verification email;
// the accounts e2e server writes it to E2E_MAIL_OUTBOX instead of sending it
// (scripts/e2e-server.mjs, lib/server/accounts/mail.ts), and these read the
// link back from there, as the user would from their inbox.

type OutboxEntry = { to: string; subject: string; url: string };

async function linksTo(email: string, subject?: string): Promise<string[]> {
  const text = await readFile(E2E_MAIL_OUTBOX, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as OutboxEntry)
    .filter((entry) => entry.to === email && (!subject || entry.subject === subject))
    .map((entry) => entry.url);
}

/** The newest verification link sent to `email`, once at least `count` have been sent. */
export async function verificationLink(email: string, count = 1): Promise<string> {
  const subject = "Verify your email for PongHub";
  await expect.poll(async () => (await linksTo(email, subject)).length, { message: `verification email to ${email}` }).toBeGreaterThanOrEqual(count);
  return (await linksTo(email, subject)).at(-1)!;
}

/** The newest password reset link sent to `email` (#357), once at least `count` have been sent. */
export async function resetLink(email: string, count = 1): Promise<string> {
  const subject = "Reset your PongHub password";
  await expect.poll(async () => (await linksTo(email, subject)).length, { message: `reset email to ${email}` }).toBeGreaterThanOrEqual(count);
  return (await linksTo(email, subject)).at(-1)!;
}

export type EmailAccount = { name: string; email: string; password: string };

/**
 * Makes a verified account through Better Auth's API, signed out. Opening the
 * link signs the browser in (autoSignInAfterVerification), so its cookies are
 * cleared afterwards.
 */
export async function createVerified(page: Page, account: EmailAccount, baseURL: string) {
  const response = await page.request.post("/backend/auth/sign-up/email", { data: account, headers: { Origin: baseURL } });
  expect(response.status()).toBe(200);
  const verified = await page.request.get(await verificationLink(account.email), { maxRedirects: 0 });
  expect(verified.status()).toBe(302);
  await page.context().clearCookies();
}

/**
 * Signs `request` up through Better Auth's API (with an invite code, if given)
 * and opens the verification link, which signs it in. Answers the new account's id.
 */
export async function signUpVerified(
  request: APIRequestContext,
  data: EmailAccount & { inviteCode?: string },
  baseURL: string,
): Promise<{ id: string }> {
  const response = await request.post("/backend/auth/sign-up/email", { data, headers: { Origin: baseURL } });
  expect(response.status(), await response.text()).toBe(200);
  const verified = await request.get(await verificationLink(data.email), { maxRedirects: 0 });
  expect(verified.status()).toBe(302);
  return { id: ((await response.json()) as { user: { id: string } }).user.id };
}
