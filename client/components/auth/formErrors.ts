/** The account form's fields, in reading order. */
export type AccountField = "name" | "email" | "password" | "inviteCode";

/**
 * Which field a server error is about, so the form can show the reason under
 * it and move focus there (#298). The server answers with a message only;
 * `tests/unit/accountFormErrors.test.ts` pins this against the messages it
 * really sends. Null: about the whole form (too many attempts, a server error).
 */
export function fieldForError(message: string): AccountField | null {
  if (/^too many/i.test(message)) return null;
  if (/invite code/i.test(message)) return "inviteCode";
  if (/^enter your email/i.test(message)) return "email";
  if (/password/i.test(message)) return "password";
  if (/email/i.test(message)) return "email";
  if (/name/i.test(message)) return "name";
  return null;
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : "Unexpected error");
