import { randomBytes } from "node:crypto";

/**
 * A password made at run time (#398): tests keep no fixed passwords, so none
 * ends up in the repo. 16 random bytes as base64url (22 characters), inside
 * Better Auth's 8-128 and never in Have I Been Pwned's list.
 */
export function testPassword(): string {
  return randomBytes(16).toString("base64url");
}
