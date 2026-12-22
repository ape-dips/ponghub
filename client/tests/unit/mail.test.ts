// The account emails (#352): sent through Resend when RESEND_API_KEY is set,
// printed locally when it isn't, refused in production without it. Resend is
// answered by the integration harness's fake, which #353 uses for the
// Better Auth flows.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeMail, linkIn, RESEND_API_KEY } from "@/tests/integration/harness/mail";
import {
  MAIL_FROM,
  addPasswordEmail,
  resetPasswordEmail,
  sendResetPasswordEmail,
  sendVerificationEmail,
  verificationEmail,
} from "@/lib/server/accounts/mail";

const URL_WITH_QUERY = "https://ponghub.no/backend/auth/verify-email?token=abc.def&callbackURL=/settings";
const user = { email: "kari@example.test" };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("sending through Resend", () => {
  it("sends the verification email from noreply@ponghub.no with the link", async () => {
    const mail = fakeMail();
    await sendVerificationEmail({ user, url: URL_WITH_QUERY });

    expect(mail.sent).toHaveLength(1);
    const [message] = mail.sent;
    expect(message.from).toBe("PongHub <noreply@ponghub.no>");
    expect(MAIL_FROM).toBe("PongHub <noreply@ponghub.no>");
    expect(message.to).toEqual(["kari@example.test"]);
    expect(message.subject).toBe("Verify your email for PongHub");
    expect(linkIn(message)).toBe(URL_WITH_QUERY);
    expect(message.html).toContain(`href="${URL_WITH_QUERY.replaceAll("&", "&amp;")}"`);
    expect(mail.authorizations).toEqual([`Bearer ${RESEND_API_KEY}`]);
  });

  it("sends the reset email with the link", async () => {
    const mail = fakeMail();
    const url = "https://ponghub.no/backend/auth/reset-password/tok123?callbackURL=/reset";
    await sendResetPasswordEmail({ user, url, hasPassword: true });

    expect(mail.to("kari@example.test").map((m) => m.subject)).toEqual(["Reset your PongHub password"]);
    expect(linkIn(mail.sent[0])).toBe(url);
    expect(mail.sent[0].html).toContain(`href="${url}"`);
  });

  it("sends an account with no password the same link to add one (#438)", async () => {
    const mail = fakeMail();
    const url = "https://ponghub.no/backend/auth/reset-password/tok123?callbackURL=/reset";
    await sendResetPasswordEmail({ user, url, hasPassword: false });

    const [message] = mail.sent;
    expect(message.subject).toBe("Add a password to your PongHub account");
    expect(message.text).not.toContain("stays the same");
    expect(linkIn(message)).toBe(url);
    expect(message.html).toContain(">Add a password</a>");
  });

  it("rejects with Resend's reason when Resend refuses the message", async () => {
    fakeMail({ fail: { status: 422, name: "validation_error", message: "The ponghub.no domain is not verified." } });
    await expect(sendVerificationEmail({ user, url: URL_WITH_QUERY })).rejects.toThrow(
      "Could not send email: The ponghub.no domain is not verified.",
    );
  });
});

describe("without RESEND_API_KEY", () => {
  it("prints the link locally instead of sending", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("VERCEL_ENV", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const log = vi.spyOn(console, "info").mockImplementation(() => {});

    await sendResetPasswordEmail({ user, url: "https://localhost:3000/reset?token=t1", hasPassword: true });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
    const printed = String(log.mock.calls[0][0]);
    expect(printed).toContain("kari@example.test");
    expect(printed).toContain("Reset your PongHub password");
    expect(printed).toContain("https://localhost:3000/reset?token=t1");
  });

  it("also writes the email to PONGHUB_MAIL_OUTBOX, one JSON line each, for e2e to open the link (#355)", async () => {
    const outbox = join(mkdtempSync(join(tmpdir(), "ponghub-mail-")), "mail.jsonl");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("PONGHUB_MAIL_OUTBOX", outbox);
    vi.spyOn(console, "info").mockImplementation(() => {});

    await sendVerificationEmail({ user, url: URL_WITH_QUERY });
    await sendVerificationEmail({ user: { email: "lars@example.test" }, url: "https://localhost:3000/v?token=2" });

    const lines = readFileSync(outbox, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    expect(lines).toEqual([
      { to: "kari@example.test", subject: "Verify your email for PongHub", url: URL_WITH_QUERY },
      { to: "lars@example.test", subject: "Verify your email for PongHub", url: "https://localhost:3000/v?token=2" },
    ]);
  });

  it("refuses in production rather than printing a link to the logs", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("VERCEL_ENV", "production");
    const log = vi.spyOn(console, "info").mockImplementation(() => {});

    await expect(sendVerificationEmail({ user, url: URL_WITH_QUERY })).rejects.toThrow("RESEND_API_KEY is not set");
    expect(log).not.toHaveBeenCalled();
  });
});

describe("the emails' copy", () => {
  const emails = [verificationEmail(URL_WITH_QUERY), resetPasswordEmail(URL_WITH_QUERY), addPasswordEmail(URL_WITH_QUERY)];

  it("follows the rubric's tone: no exclamation marks, please or successfully", () => {
    for (const email of emails) {
      for (const part of [email.subject, email.text, email.html]) {
        expect(part).not.toMatch(/!|please|successfully/i);
      }
    }
  });

  it("escapes the link in the HTML version", () => {
    const html = verificationEmail('https://ponghub.no/x?a=1&b="<script>').html;
    expect(html).not.toContain("<script>");
    expect(html).toContain("&amp;b=&quot;&lt;script&gt;");
  });
});
