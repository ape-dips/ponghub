// A fake Resend for account emails (#352): answers POST https://api.resend.com/emails
// the way Resend does, keeps every message the app sent, passes Have I Been
// Pwned's URLs on to its fake (pwnedPasswords.ts) and refuses any other URL so a
// test never reaches the real network. The app's mail module runs for real,
// Resend SDK included; only the HTTP call is answered here, as github.ts
// does for GitHub. Don't combine it with fakeGitHub() in one test: both answer
// fetch.
import { vi } from "vitest";
import { answerPwnedPasswords } from "./pwnedPasswords";

export const RESEND_API_KEY = "re_test_key";
const EMAILS_URL = "https://api.resend.com/emails";

export type SentMail = { from: string; to: string[]; subject: string; text: string; html: string };

type Options = {
  /** Resend refuses the message with this status and error body. */
  fail?: { status: number; name: string; message: string };
  /** Resend answers only once this settles, like a slow network. */
  until?: Promise<unknown>;
};

export function fakeMail(initial: Options = {}) {
  let options = initial;
  const sent: SentMail[] = [];
  const authorizations: (string | null)[] = [];
  vi.stubEnv("RESEND_API_KEY", RESEND_API_KEY);

  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const pwned = answerPwnedPasswords(input, init);
    if (pwned) return pwned;
    if (url !== EMAILS_URL || init?.method !== "POST") {
      throw new Error(`Unexpected fetch in a test: ${url}`);
    }
    authorizations.push(new Headers(init.headers).get("authorization"));
    await options.until;
    if (options.fail) {
      const { status, ...error } = options.fail;
      return Response.json({ statusCode: status, ...error }, { status });
    }
    const body = JSON.parse(String(init.body)) as Omit<SentMail, "to"> & { to: string | string[] };
    sent.push({ ...body, to: ([] as string[]).concat(body.to) });
    return Response.json({ id: `email-${sent.length}` });
  });

  return {
    /** Every message Resend accepted, oldest first. */
    sent,
    /** The Authorization header of each call. */
    authorizations,
    /** The messages sent to this address, oldest first. */
    to: (address: string) => sent.filter((mail) => mail.to.includes(address)),
    /** Changes how Resend answers from now on. */
    set(next: Options) {
      options = next;
    },
    restore: () => spy.mockRestore(),
  };
}

/** The first link in a message's plain text: what the user would open. */
export function linkIn(mail: Pick<SentMail, "text">): string {
  const match = mail.text.match(/https?:\/\/\S+/);
  if (!match) throw new Error(`No link in the email: ${mail.text}`);
  return match[0];
}
