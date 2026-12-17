import "server-only";

import { auth } from "@/lib/server/accounts/betterAuth";

// Better Auth's users (#354), as our account code needs them: who a request is
// signed in as, and whether a user id still has a user in Postgres. Their
// memberships, player links and site admin entries stay in Redis, in the record
// keyed by the same id (lib/server/accounts/storage.ts).

/** What our account code reads of a Better Auth user. */
export type AuthUser = { id: string; name: string; email: string; createdAt: Date };

const pick = ({ id, name, email, createdAt }: AuthUser): AuthUser => ({ id, name, email, createdAt });

/**
 * The user signed in with Better Auth's session cookie, or null. Reads the
 * request's own headers, not next/headers, so route handlers run the same in
 * the integration tests. Without the cookie Better Auth answers without a query.
 */
export async function sessionAuthUser(request: Request): Promise<AuthUser | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session ? pick(session.user) : null;
}

/** The Better Auth user with this id, or null when Postgres has none. */
export async function findAuthUser(id: string): Promise<AuthUser | null> {
  const user = await (await auth.$context).internalAdapter.findUserById(id);
  return user ? pick(user) : null;
}
