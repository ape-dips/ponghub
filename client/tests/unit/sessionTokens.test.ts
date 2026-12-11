import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const WEEK = 604800;

async function load() {
  vi.resetModules();
  const tokens = await import("@/lib/server/accounts/tokens");
  const auth = await import("@/lib/server/auth");
  return { ...tokens, ...auth };
}

const tamper = (token: string, change: (payload: Record<string, unknown>) => void) => {
  const [payload, signature] = token.split(".");
  const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  change(decoded);
  return `${Buffer.from(JSON.stringify(decoded)).toString("base64url")}.${signature}`;
};

describe("v2 session tokens", () => {
  beforeEach(() => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "shared");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "auth-secret");
    vi.stubEnv("PONGHUB_AUTH_TOKEN_TTL_SECONDS", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("round-trips the user id and token version with a week's expiry", async () => {
    const { issueSessionToken, readSessionToken } = await load();
    const token = issueSessionToken({ userId: "u_8f3a", tokenVersion: 3 }, NOW);

    expect(readSessionToken(token, NOW)).toEqual({
      userId: "u_8f3a",
      tokenVersion: 3,
      issuedAt: NOW / 1000,
      expiresAt: NOW / 1000 + WEEK,
    });
  });

  it("carries a versioned payload: v, type, sub, ver, iat, exp", async () => {
    const { issueSessionToken } = await load();
    const [payload] = issueSessionToken({ userId: "u1", tokenVersion: 0 }, NOW).split(".");

    expect(JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))).toEqual({
      v: 2,
      type: "session",
      sub: "u1",
      ver: 0,
      iat: NOW / 1000,
      exp: NOW / 1000 + WEEK,
    });
  });

  it("follows PONGHUB_AUTH_TOKEN_TTL_SECONDS", async () => {
    vi.stubEnv("PONGHUB_AUTH_TOKEN_TTL_SECONDS", "60");
    const { issueSessionToken, readSessionToken } = await load();
    const token = issueSessionToken({ userId: "u1", tokenVersion: 0 }, NOW);
    expect(readSessionToken(token, NOW)?.expiresAt).toBe(NOW / 1000 + 60);
  });

  it("rejects a token once it expires", async () => {
    const { issueSessionToken, readSessionToken } = await load();
    const token = issueSessionToken({ userId: "u1", tokenVersion: 0 }, NOW);

    expect(readSessionToken(token, NOW + (WEEK - 1) * 1000)).not.toBeNull();
    expect(readSessionToken(token, NOW + WEEK * 1000)).toBeNull();
  });

  it.each([
    ["user id", (p: Record<string, unknown>) => (p.sub = "someone-else")],
    ["token version", (p: Record<string, unknown>) => (p.ver = 4)],
    ["expiry", (p: Record<string, unknown>) => (p.exp = Number(p.exp) + WEEK)],
  ])("rejects a token whose %s was changed", async (_field, change) => {
    const { issueSessionToken, readSessionToken } = await load();
    const token = issueSessionToken({ userId: "u1", tokenVersion: 3 }, NOW);
    expect(readSessionToken(tamper(token, change), NOW)).toBeNull();
  });

  it.each(["", "abc", "a.b.c", ".", "e30.", "not base64!.sig"])("rejects garbage %j", async (token) => {
    const { readSessionToken } = await load();
    expect(readSessionToken(token, NOW)).toBeNull();
  });

  it("rejects a token signed with another secret", async () => {
    const { issueSessionToken } = await load();
    const token = issueSessionToken({ userId: "u1", tokenVersion: 0 }, NOW);
    vi.stubEnv("PONGHUB_AUTH_SECRET", "rotated");
    const { readSessionToken } = await load();
    expect(readSessionToken(token, NOW)).toBeNull();
  });

  it("never accepts an old shared-code token as a v2 session", async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      const { generateAuthToken, readSessionToken } = await load();
      expect(readSessionToken(generateAuthToken(), NOW)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("is never accepted as an old shared-code token", async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      const { issueSessionToken, isTokenValid } = await load();
      expect(isTokenValid(issueSessionToken({ userId: "u1", tokenVersion: 0 }, NOW))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses to sign with only the shared code: everyone knows it, so they could forge sessions (#280)", async () => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    const { issueSessionToken } = await load();
    expect(() => issueSessionToken({ userId: "u1", tokenVersion: 0 }, NOW)).toThrow(
      "Set PONGHUB_AUTH_SECRET to sign session tokens",
    );
  });

  it("rejects a session forged with a key derived from the shared code (#280)", async () => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    const { readSessionToken } = await load();
    // What anyone with the access code could compute under the old fallback.
    const derived = crypto.createHash("sha256").update("ponghub-token-key:shared").digest("hex");
    const key = Buffer.from(crypto.hkdfSync("sha256", derived, "ponghub-tokens", "session-v2", 32));
    const payload = Buffer.from(
      JSON.stringify({ v: 2, type: "session", sub: "site-admin", ver: 0, iat: NOW / 1000, exp: NOW / 1000 + WEEK }),
    ).toString("base64url");
    const forged = `${payload}.${crypto.createHmac("sha256", key).update(payload).digest("base64url")}`;

    expect(readSessionToken(forged, NOW)).toBeNull();
  });

  it("refuses to sign without any secret, instead of using a key anyone could compute", async () => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    const { issueSessionToken, readSessionToken } = await load();

    expect(() => issueSessionToken({ userId: "u1", tokenVersion: 0 }, NOW)).toThrow(
      "Set PONGHUB_AUTH_SECRET to sign session tokens",
    );
    expect(readSessionToken("e30.c2ln", NOW)).toBeNull();
  });

  it.each([
    [{ userId: "", tokenVersion: 0 }],
    [{ userId: "u1", tokenVersion: -1 }],
    [{ userId: "u1", tokenVersion: 1.5 }],
  ])("refuses to issue a token for invalid claims %j", async (claims) => {
    const { issueSessionToken } = await load();
    expect(() => issueSessionToken(claims, NOW)).toThrow("Invalid session claims");
  });
});

describe("GitHub sign-in state tokens", () => {
  const STATE = { state: "s".repeat(43), verifier: "v".repeat(43), returnTo: "/players" };

  beforeEach(() => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "shared");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "auth-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("round-trips state, verifier, returnTo and the user to link, for 10 minutes", async () => {
    const { issueOAuthState, readOAuthState } = await load();
    const token = issueOAuthState({ ...STATE, linkUserId: "u1" }, NOW);

    expect(readOAuthState(token, NOW)).toEqual({ ...STATE, linkUserId: "u1" });
    expect(readOAuthState(issueOAuthState(STATE, NOW), NOW)).toEqual({ ...STATE, linkUserId: null });
    expect(readOAuthState(token, NOW + 599_000)).not.toBeNull();
    expect(readOAuthState(token, NOW + 600_000)).toBeNull();
  });

  it("rejects a changed state", async () => {
    const { issueOAuthState, readOAuthState } = await load();
    const token = issueOAuthState(STATE, NOW);
    expect(readOAuthState(tamper(token, (p) => (p.state = "x".repeat(43))), NOW)).toBeNull();
  });

  it("is never accepted as a session, and a session never as state", async () => {
    const { issueOAuthState, readOAuthState, issueSessionToken, readSessionToken } = await load();
    expect(readSessionToken(issueOAuthState(STATE, NOW), NOW)).toBeNull();
    expect(readOAuthState(issueSessionToken({ userId: "u1", tokenVersion: 0 }, NOW), NOW)).toBeNull();
  });
});
