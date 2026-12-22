import "server-only";

import { APIError } from "better-auth/api";
import { deletionStorage, lockForDeletion, releaseDeletionLock } from "@/lib/server/accounts/deletionLock";
import { SelfService } from "@/lib/server/accounts/selfService";
import { sendAccountDeletedEmail } from "@/lib/server/accounts/mail";
import { ConflictError, ServiceUnavailableError } from "@/lib/server/errors";

// Deleting your own account (#433) is Better Auth's deleteUser (POST
// /backend/auth/delete-user, with the password or from a session signed in within
// the last day). These are its beforeDelete and afterDelete (betterAuth.ts). The
// account lock is held from one to the other (#448, deletionLock.ts).

/**
 * Takes the account lock, then refuses (409) while the user is the only admin of
 * a league or the site's last site admin; Better Auth then deletes nothing. Our
 * errors become Better Auth's APIError, which it answers with `{ message, code }`.
 */
export async function beforeDeleteUser(user: { id: string }): Promise<void> {
  try {
    await new SelfService(await lockForDeletion()).refuseDeletion(user.id);
  } catch (error) {
    if (error instanceof ConflictError) throw new APIError("CONFLICT", { message: error.message, code: "ACCOUNT_STILL_NEEDED" });
    if (error instanceof ServiceUnavailableError) throw new APIError("SERVICE_UNAVAILABLE", { message: error.message, code: "ACCOUNT_BUSY" });
    throw error;
  }
}

/**
 * Better Auth has deleted the user, their sessions and sign-in methods: our
 * record in Redis goes too, with every membership and stored site admin entry,
 * and their players leave the Leaderboard (#332). Then the lock goes, and the
 * address Better Auth loaded before deleting (`user`) is told (#472). Better
 * Auth only calls this once the user is gone; a failed send is logged, never
 * thrown (mail.ts).
 */
export async function afterDeleteUser(user: { id: string; email?: string | null }): Promise<void> {
  try {
    await new SelfService(deletionStorage()).cleanUpDeleted(user.id);
  } finally {
    await releaseDeletionLock();
    await sendAccountDeletedEmail(user);
  }
}
