import { describe, expect, it } from "vitest";
import { VERIFY_NOTICES, verifyCallback, verifyReturn } from "@/components/auth/emailVerification";

// The verification link returns to the page it was sent from, marked, with
// Better Auth's error code when it failed (#379). The redirects themselves are
// in tests/integration/betterAuthSignUp.test.ts, the pages in
// tests/e2e/accounts/email-verification.spec.ts.

describe("verifyCallback", () => {
  it("marks the page the link returns to", () => {
    expect(verifyCallback("/")).toBe("/?verify=email");
    expect(verifyCallback("/players?season=2")).toBe("/players?season=2&verify=email");
  });
});

describe("verifyReturn", () => {
  it("is null for an address without the mark", () => {
    expect(verifyReturn("http://localhost:3000/players?error=TOKEN_EXPIRED")).toBeNull();
    expect(verifyReturn("http://localhost:3000/?verify=phone")).toBeNull();
  });

  it("reads a verified link and gives the address back without the mark", () => {
    expect(verifyReturn("http://localhost:3000/players?season=2&verify=email#top")).toEqual({ outcome: "done", href: "/players?season=2#top" });
  });

  it.each([
    ["TOKEN_EXPIRED", VERIFY_NOTICES.expired],
    ["INVALID_TOKEN", VERIFY_NOTICES.broken],
    ["USER_NOT_FOUND", VERIFY_NOTICES.noAccount],
    ["SOMETHING_NEW", VERIFY_NOTICES.broken],
  ])("says what went wrong for %s", (code, notice) => {
    expect(verifyReturn(`http://localhost:3000/?verify=email&error=${code}`)).toEqual({ outcome: "failed", notice, href: "/" });
  });
});
