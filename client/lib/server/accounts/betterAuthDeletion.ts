import "server-only";

import { APIError } from "better-auth/api";
import { SelfService } from "@/lib/server/accounts/selfService";
import { ConflictError } from "@/lib/server/errors";

// Deleting your own account (#433) is Better Auth's deleteUser (POST
// /backend/auth/delete-user, with the password or from a session signed in within
// the last day). These are its beforeDelete and afterDelete (betterAuth.ts).

/**
 * Refuses (409) while the user is the only admin of a league or the site's last
 * site admin; Better Auth then deletes nothing. Our 409 becomes Better Auth's
 * APIError, which it answers with `{ message, code }`.
 */
export async function beforeDeleteUser(user: { id: string }): Promise<void> {
  try {
    await new SelfService().refuseDeletion(user.id);
  } catch (error) {
    if (error instanceof ConflictError) throw new APIError("CONFLICT", { message: error.message, code: "ACCOUNT_STILL_NEEDED" });
    throw error;
  }
}

/**
 * Better Auth has deleted the user, their sessions and sign-in methods: our
 * record in Redis goes too, with every membership and stored site admin entry,
 * and their players leave the Leaderboard (#332).
 */
export async function afterDeleteUser(user: { id: string }): Promise<void> {
  await new SelfService().cleanUpDeleted(user.id);
}
