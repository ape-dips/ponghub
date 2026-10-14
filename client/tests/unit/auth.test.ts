import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  generateAuthToken,
  isTokenValid,
  requireAuthToken,
  sharedSecretMatches,
} from "@/lib/server/auth";
import { UnauthorizedError } from "@/lib/server/errors";

const b64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

// Builds a token the way an attacker who knows a signing key would.
function forgeToken(signingKey: string, exp = Math.floor(Date.now() / 1000) + 3600): string {
  const payload = b64url(JSON.stringify({ type: "session", exp }));
  const signature = b64url(crypto.createHmac("sha256", signingKey).update(payload).digest());
  return `${payload}.${signature}`;
}

const requestWithToken = (token?: string) =>
  new Request("http://localhost/backend/matches", {
    method: "POST",
    headers: token ? { "X-Ponghub-Token": token } : {},
  });

describe("auth", () => {
  beforeEach(() => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "office-secret");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("accepts tokens it issued", () => {
    expect(isTokenValid(generateAuthToken())).toBe(true);
  });

  it("rejects tokens signed with the old hard-coded dev secret", () => {
    expect(isTokenValid(forgeToken("ponghub-dev-secret-change-me"))).toBe(false);
  });

  it("rejects tokens signed with the empty string", () => {
    expect(isTokenValid(forgeToken(""))).toBe(false);
  });

  it("invalidates tokens when the shared secret changes and no auth secret is set", () => {
    const token = generateAuthToken();
    vi.stubEnv("PONGHUB_SHARED_SECRET", "rotated-secret");
    expect(isTokenValid(token)).toBe(false);
  });

  it("signs with PONGHUB_AUTH_SECRET when it is set", () => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "dedicated-signing-key");
    expect(isTokenValid(forgeToken("dedicated-signing-key"))).toBe(true);
    // Rotating the shared secret no longer logs everyone out.
    const token = generateAuthToken();
    vi.stubEnv("PONGHUB_SHARED_SECRET", "rotated-secret");
    expect(isTokenValid(token)).toBe(true);
  });

  it("rejects a token whose payload was tampered with", () => {
    const [, signature] = generateAuthToken().split(".");
    const farFuture = b64url(JSON.stringify({ type: "session", exp: 4_000_000_000 }));
    expect(isTokenValid(`${farFuture}.${signature}`)).toBe(false);
  });

  it("rejects expired tokens", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const token = generateAuthToken();
    vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));
    expect(isTokenValid(token)).toBe(false);
  });

  it("rejects malformed tokens", () => {
    for (const token of ["", "abc", "abc.", ".abc", "a.b.c"]) {
      expect(isTokenValid(token)).toBe(false);
    }
  });

  it("matches the shared secret exactly", () => {
    expect(sharedSecretMatches("office-secret")).toBe(true);
    expect(sharedSecretMatches("office-secre")).toBe(false);
    expect(sharedSecretMatches("")).toBe(false);
  });

  describe("requireAuthToken", () => {
    it("throws UnauthorizedError without a token", () => {
      expect(() => requireAuthToken(requestWithToken())).toThrow(UnauthorizedError);
    });

    it("throws UnauthorizedError for a forged token", () => {
      expect(() =>
        requireAuthToken(requestWithToken(forgeToken("ponghub-dev-secret-change-me"))),
      ).toThrow(UnauthorizedError);
    });

    it("accepts a valid token in X-Ponghub-Token or Authorization: Bearer", () => {
      const token = generateAuthToken();
      expect(() => requireAuthToken(requestWithToken(token))).not.toThrow();
      const bearer = new Request("http://localhost/", {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(() => requireAuthToken(bearer)).not.toThrow();
    });

    it("allows everything when auth is disabled", () => {
      vi.stubEnv("PONGHUB_SHARED_SECRET", "");
      expect(() => requireAuthToken(requestWithToken())).not.toThrow();
    });
  });
});
