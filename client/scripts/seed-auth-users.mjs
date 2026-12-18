// Writes the seed's email accounts into Better Auth's Postgres (#356), through
// Better Auth's own server API (auth.api.signUpEmail), so it hashes the password
// exactly as the app's sign-in checks it. The app's instance
// (lib/server/accounts/betterAuth.ts) is TypeScript with path aliases a plain
// node script can't load; this one has the same database and the same default
// password hashing, plus two seed-only settings:
//   - each user gets the seed's id ("seed-ida"), so the records seed-writer.mjs
//     stores in Redis (memberships, site admins) find them
//   - the email counts as verified, so the account signs in without an email.
// It sends no email and makes no session.
//
// Reseeding first deletes every user whose id starts with "seed-" (with their
// sessions and passwords), and any user holding a seed account's email.
import crypto from "node:crypto";
import { betterAuth } from "better-auth";
import pg from "pg";
import { SEED_ID_PREFIX, SEED_PASSWORD } from "./seed-accounts.mjs";

// Better Auth wants a secret even though nothing here signs anything with it:
// password hashes don't use it, and the seed makes no sessions or emails.
const SEED_SECRET = "ponghub-seed-accounts-sign-nothing-0123456789";

/**
 * Better Auth on `database` (a pg Pool, or a Kysely dialect config as the
 * integration harness passes), for seeding. `close()` is the caller's: pass a
 * pool you end afterwards.
 */
export function seedAuth(database) {
  let nextUserId = null;
  const auth = betterAuth({
    database,
    secret: SEED_SECRET,
    baseURL: "http://localhost",
    basePath: "/backend/auth",
    logger: { level: "error" },
    emailAndPassword: { enabled: true, autoSignIn: false },
    databaseHooks: {
      user: { create: { before: async (user) => ({ data: { ...user, emailVerified: true } }) } },
    },
    advanced: {
      database: {
        generateId: ({ model }) => (model === "user" && nextUserId ? nextUserId : crypto.randomUUID()),
      },
    },
  });

  return {
    /**
     * Replaces the previous seed's users with `users` ({ id, name, email }),
     * each signing in with SEED_PASSWORD. Answers how many it wrote.
     */
    async replaceUsers(users) {
      const { internalAdapter } = await auth.$context;
      const previous = await internalAdapter.listUsers(undefined, undefined, undefined, [
        { field: "id", operator: "starts_with", value: SEED_ID_PREFIX },
      ]);
      for (const user of previous) await internalAdapter.deleteUser(user.id);
      for (const { email } of users) {
        const holder = await internalAdapter.findUserByEmail(email);
        if (holder) await internalAdapter.deleteUser(holder.user.id);
      }
      for (const { id, name, email } of users) {
        nextUserId = id;
        try {
          await auth.api.signUpEmail({ body: { name, email, password: SEED_PASSWORD } });
        } finally {
          nextUserId = null;
        }
      }
      return users.length;
    },
  };
}

/** The users seed-writer.mjs stores as Better Auth users: every seed account with an email. */
export const authUsersOf = (accounts) =>
  accounts.users.filter((user) => user.betterAuth).map(({ id, name, email }) => ({ id, name, email }));

/**
 * Replaces the seed's Better Auth users in the Postgres database at `url` with
 * the email accounts in `accounts` (buildAccounts()). Answers how many it wrote.
 * The database needs Better Auth's tables (`pnpm db:migrate`).
 */
export async function seedAuthUsersAt(url, accounts) {
  const pool = new pg.Pool({ connectionString: url });
  try {
    return await seedAuth(pool).replaceUsers(authUsersOf(accounts));
  } finally {
    await pool.end();
  }
}
