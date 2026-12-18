import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
// On a Vercel preview (#373) the links in Better Auth's emails point at the host
// the sign-up came to: the branch URL or the deployment's own URL. Any other host
// gets the deployment's URL, never its own. The local base URL (localhost:3000)
// is covered by betterAuthEmail.test.ts.

const BRANCH = "ponghub-git-task-373-ape-dips.vercel.app";
const DEPLOYMENT = "ponghub-k7f2abc-ape-dips.vercel.app";
const PREVIEW_ENV = { VERCEL_ENV: "preview", VERCEL_BRANCH_URL: BRANCH, VERCEL_URL: DEPLOYMENT };

// Better Auth reads its base URL when lib/server/accounts/betterAuth.ts loads,
// and the setup file has already loaded every route. So: the preview's variables
// first, then the harness (and with it the routes) again, from fresh modules. The
// setup file's next/server mock outlives the reset, so it's made again here: the
// routes' after() and the harness's settleAfterTasks() share one queue. The
// variables are removed after this file.
Object.assign(process.env, PREVIEW_ENV);
vi.resetModules();
vi.doMock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (await import("./harness/after")).after,
}));
const { migrateAuthDatabase } = await import("./harness/authDatabase");
const { fakeMail, linkIn } = await import("./harness/mail");
const { emailBrowser } = await import("./harness/betterAuth");

afterAll(() => {
  for (const name of Object.keys(PREVIEW_ENV)) delete process.env[name];
});

let mail: ReturnType<typeof fakeMail>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => mail.restore());

describe("the verification link on a preview", () => {
  it.each([
    ["branch", BRANCH],
    ["deployment", DEPLOYMENT],
  ])("points at the %s URL the sign-up came from, and opening it signs in", async (_, host) => {
    const kari = emailBrowser({ origin: `https://${host}` });
    expect((await kari.signUp()).status).toBe(200);

    const link = linkIn(mail.to(kari.account.email)[0]);
    expect(link).toMatch(new RegExp(`^https://${host.replaceAll(".", "\\.")}/backend/auth/verify-email\\?token=`));

    expect((await kari.open(link)).status).toBe(302);
    expect(kari.cookieValue()).not.toBeNull();
  });

  it("points at the deployment URL for a host outside the list, never at that host", async () => {
    const kari = emailBrowser({ origin: `https://${BRANCH}` });
    const res = await kari.send("POST", "https://ponghub-evil.vercel.app/backend/auth/sign-up/email", kari.account);
    expect(res.status).toBe(200);

    const link = linkIn(mail.to(kari.account.email)[0]);
    expect(new URL(link).origin).toBe(`https://${DEPLOYMENT}`);
  });
});
