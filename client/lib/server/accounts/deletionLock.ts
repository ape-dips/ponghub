import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { AccountStorage } from "@/lib/server/accounts/storage";
import { ServerError } from "@/lib/server/errors";

// Deleting an account (#433) is Better Auth's deleteUser: our refusals run in its
// beforeDelete, then Better Auth deletes, then our cleanup runs in afterDelete.
// The account lock is held from the refusals until the cleanup (#448), so two
// admins deleting at once can't both pass the check: the second waits and sees
// the first one gone. Better Auth doesn't call afterDelete when its delete fails,
// so the lock belongs to the request: runDeletion() releases it when the request
// ends, deleted or not. Nothing holds it longer than one delete.

type Deletion = { storage: AccountStorage; release: (() => Promise<void>) | null };

const deletions = new AsyncLocalStorage<Deletion>();

/**
 * Runs one POST /backend/auth/delete-user request (betterAuthRoute.ts). The lock
 * its beforeDelete took is released when it ends, whatever happened.
 */
export async function runDeletion<T>(request: () => Promise<T>, storage = new AccountStorage()): Promise<T> {
  const deletion: Deletion = { storage, release: null };
  try {
    return await deletions.run(deletion, request);
  } finally {
    await deletion.release?.();
  }
}

function current(): Deletion {
  const deletion = deletions.getStore();
  // Only Better Auth's delete-user endpoint deletes, through runDeletion().
  if (!deletion) throw new ServerError("Deleting an account outside POST /backend/auth/delete-user");
  return deletion;
}

/**
 * beforeDelete: takes the account lock for the rest of this delete (waiting for
 * another account write, 503 after 8s) and returns the storage that holds it.
 */
export async function lockForDeletion(): Promise<AccountStorage> {
  const deletion = current();
  deletion.release ??= await deletion.storage.holdWriteLock();
  return deletion.storage;
}

/** afterDelete: the storage still holding the lock, for the cleanup. */
export function deletionStorage(): AccountStorage {
  return current().storage;
}

/** afterDelete, once the cleanup is done: frees the lock for the next account write. */
export async function releaseDeletionLock(): Promise<void> {
  const deletion = current();
  await deletion.release?.();
  deletion.release = null;
}
