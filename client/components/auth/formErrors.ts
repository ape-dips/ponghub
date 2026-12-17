/** The account form's fields, in reading order. Which one an error is about: authErrors.ts. */
export type AccountField = "name" | "email" | "password" | "inviteCode";

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : "Unexpected error");
