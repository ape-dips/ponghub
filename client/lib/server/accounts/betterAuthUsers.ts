import "server-only";

import { isAPIError } from "better-auth/api";
import { auth } from "@/lib/server/accounts/betterAuth";
import { HttpError } from "@/lib/server/errors";
import type { AuthAccount } from "@/lib/server/accounts/storage";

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

/** Deletes the Better Auth user with this id, their sessions and sign-in methods with them. */
export async function deleteAuthUser(id: string): Promise<void> {
  await (await auth.$context).internalAdapter.deleteUser(id);
}

/** The Better Auth user with this id, or null when Postgres has none. */
export async function findAuthUser(id: string): Promise<AuthUser | null> {
  const user = await (await auth.$context).internalAdapter.findUserById(id);
  return user ? pick(user) : null;
}

/**
 * The sign-in methods (#359) of the Better Auth user with this id, oldest first:
 * providerId "credential" is email and password, "github" is GitHub with its
 * numeric user id as accountId.
 */
export async function authAccountsOf(userId: string): Promise<AuthAccount[]> {
  const accounts = await (await auth.$context).internalAdapter.findAccounts(userId);
  return accounts.map(({ id, providerId, accountId }) => ({ id, providerId, accountId }));
}

/** How long Settings waits for GitHub to name the connected account (#392). */
export const GITHUB_LOGIN_TIMEOUT_MS = 3000;

/**
 * The GitHub login of one of the request's signed-in user's GitHub sign-in
 * methods (`accountId` is Better Auth's id for the account row, not GitHub's),
 * or null when GitHub doesn't say. Better Auth's accountInfo asks GitHub for the
 * profile with the stored access token, so a login renamed on GitHub shows up.
 * Its own /account-info endpoint stays off (disabledPaths); this is the server API.
 * A refused token, a GitHub error and no answer within the timeout are all null:
 * the page says "Connected" then. The late request is left to finish by itself,
 * since accountInfo takes no abort signal.
 */
export async function githubLoginOf(request: Request, accountId: string): Promise<string | null> {
  const asked = auth.api
    .accountInfo({ headers: request.headers, query: { accountId } })
    .then((info) => {
      const login = (info.data as { login?: unknown } | null)?.login;
      return typeof login === "string" && login !== "" ? login : null;
    })
    .catch(() => null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), GITHUB_LOGIN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([asked, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

/** The id of the user who signs in with this provider account (a GitHub id), or null. */
export async function userIdOfAuthAccount(providerId: string, accountId: string): Promise<string | null> {
  const account = await (await auth.$context).internalAdapter.findAccountByKey({ providerId, accountId });
  return account?.userId ?? null;
}

/**
 * Removes a sign-in method from the request's signed-in user, through Better
 * Auth's unlinkAccount: it refuses the last one, and wants a fresh session.
 */
export async function unlinkAuthAccount(request: Request, accountId: string): Promise<void> {
  try {
    await auth.api.unlinkAccount({ headers: request.headers, body: { accountId } });
  } catch (error) {
    // Its refusal (a session too old to change sign-in methods, say) as our error, with its status.
    if (isAPIError(error)) throw new HttpError(error.statusCode, error.body?.message ?? error.message);
    throw error;
  }
}

/** Which of these ids Postgres still has a Better Auth user for (#375), in one query. */
export async function existingAuthUserIds(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const users = await (await auth.$context).adapter.findMany<{ id: string }>({
    model: "user",
    where: [{ field: "id", operator: "in", value: ids }],
    select: ["id"],
    // findMany returns at most 100 rows unless told otherwise.
    limit: ids.length,
  });
  return new Set(users.map((user) => user.id));
}
