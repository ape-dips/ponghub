import { afterEach, beforeEach, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { resetAuthDatabase } from "./harness/authDatabase";
import { fakeRedisStore } from "./harness/fakeRedis";
import { outbox } from "./harness/outbox";
import { answerPwnedPasswords, pwnedPasswords } from "./harness/pwnedPasswords";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

vi.mock("@/lib/server/redis", () => import("./harness/fakeRedis"));
// Better Auth's Postgres: PGlite in memory, a fresh database per test file (#351).
vi.mock("@/lib/server/accounts/database", () => import("./harness/authDatabase"));
// after() needs a request Next is serving; the harness queues the tasks and runs them
// once the response is back (harness/after.ts). The rest of next/server is real.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (await import("./harness/after")).after,
}));

// Better Auth hashes passwords with scrypt, slow on purpose; nearly every test
// here signs up, so the harness gives it a cheap hash instead (Better Auth's
// emailAndPassword.password option), as it did for the hand-written sign-in
// before #356. The app's and the seed's Better Auth both get it.
vi.mock("better-auth", async (importOriginal) => {
  const real = await importOriginal<typeof import("better-auth")>();
  const crypto = await import("node:crypto");
  const digest = (password: string, salt: string) => crypto.scryptSync(password, salt, 16, { N: 16 }).toString("hex");
  const password = {
    hash: async (plain: string) => {
      const salt = crypto.randomBytes(8).toString("hex");
      return `${salt}:${digest(plain, salt)}`;
    },
    verify: async ({ hash, password: plain }: { hash: string; password: string }) => {
      const [salt, expected] = hash.split(":");
      return digest(plain, salt) === expected;
    },
  };
  const betterAuth: typeof real.betterAuth = (options) =>
    real.betterAuth({ ...options, emailAndPassword: { enabled: true, ...options.emailAndPassword, password } });
  return { ...real, betterAuth };
});

// Account emails also go to harness/outbox.ts, so the harness can open the
// verification link (accounts.ts). With RESEND_API_KEY (fakeMail() in
// harness/mail.ts) the real module then sends them through Resend's SDK to the
// fake Resend; without it the app would print them to the terminal.
vi.mock("@/lib/server/accounts/mail", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/server/accounts/mail")>();
  const { outbox } = await import("./harness/outbox");
  type Recipient = Parameters<typeof real.sendVerificationEmail>[0];
  const keptWithoutKey = <R extends Recipient>(send: (recipient: R) => Promise<void>) => async (recipient: R) => {
    outbox.push({ to: recipient.user.email, url: recipient.url });
    if (process.env.RESEND_API_KEY) await send(recipient);
  };
  return {
    ...real,
    sendVerificationEmail: keptWithoutKey(real.sendVerificationEmail),
    sendResetPasswordEmail: keptWithoutKey(real.sendResetPasswordEmail),
  };
});

// Better Auth checks every new password with Have I Been Pwned (#358); the fake
// answers instead (harness/pwnedPasswords.ts). Any other URL goes on as before.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => answerPwnedPasswords(input, init) ?? realFetch(input, init);

beforeEach(async () => {
  fakeRedisStore.clear();
  pwnedPasswords.reset();
  await resetAuthDatabase();
  outbox.length = 0;
  vi.stubEnv("PONGHUB_SHARED_SECRET", SHARED_SECRET);
  // Accounts need it (#280).
  vi.stubEnv("PONGHUB_AUTH_SECRET", "integration-auth-secret");
  // Social sign-in is off unless a test turns it on: configureGitHub() in
  // harness/github.ts (#359), configureOidc() in harness/oidc.ts (#360).
  for (const provider of ["GITHUB", "GOOGLE", "MICROSOFT"]) {
    vi.stubEnv(`${provider}_CLIENT_ID`, "");
    vi.stubEnv(`${provider}_CLIENT_SECRET`, "");
  }
  // Accounts are off in production (lib/featureToggles.ts); the suite tests them on,
  // and accounts.test.ts checks that turning them off hides every account route.
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "true");
  resetFeatureToggleCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
