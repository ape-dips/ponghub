import { describe, expect, it, vi } from "vitest";
import { fieldForError } from "@/components/auth/formErrors";
import { parseSignUp } from "@/lib/server/accounts/users";
import { ConflictError, TooManyRequestsError } from "@/lib/server/errors";

// users.ts reaches the Redis client through its storage; parseSignUp never uses it.
vi.mock("@/lib/server/redis", () => ({ kvDebug: vi.fn(), kvDebugEnabled: () => false }));

// The account form puts the server's reason under the field at fault and
// focuses it (#298). The server sends only a message, so this pins the
// mapping against the messages the server really throws.

const thrown = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected a throw");
};

const valid = { name: "Ingrid Berg", email: "ingrid@example.com", password: "correct-horse-battery" };

describe("fieldForError", () => {
  it.each([
    ["a missing name", thrown(() => parseSignUp({ ...valid, name: "" })), "name"],
    ["a long name", thrown(() => parseSignUp({ ...valid, name: "x".repeat(500) })), "name"],
    ["a bad email", thrown(() => parseSignUp({ ...valid, email: "not-an-email" })), "email"],
    ["a short password", thrown(() => parseSignUp({ ...valid, password: "short" })), "password"],
    ["a long password", thrown(() => parseSignUp({ ...valid, password: "x".repeat(2000) })), "password"],
    ["a taken email", new ConflictError("An account with that email already exists").message, "email"],
    ["a wrong invite code", "Wrong invite code", "inviteCode"],
    ["a wrong password", "Wrong email or password", "password"],
    ["an empty sign-in", "Enter your email and password", "email"],
  ])("%s goes to its field", (_, message, field) => {
    expect(fieldForError(message)).toBe(field);
  });

  it.each([
    ["too many wrong invite codes", new TooManyRequestsError("wrong invite codes", 60_000).message],
    ["too many sign-ups", new TooManyRequestsError("sign-ups from this network", 60_000).message],
    ["too many sign-in attempts", "Too many wrong attempts. Try again in 3 minutes."],
    ["a server error", "Unexpected error"],
  ])("%s belongs to the whole form", (_, message) => {
    expect(fieldForError(message)).toBeNull();
  });
});
