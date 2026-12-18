import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The GitHub sign-in state cookie's token (#268). The hand-written session
// tokens that shared this signing code went in #356.

const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);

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

describe("GitHub sign-in state tokens", () => {
  const STATE = { state: "s".repeat(43), verifier: "v".repeat(43), returnTo: "/players", linkUserId: "u1" };

  beforeEach(() => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "shared");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "auth-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("round-trips state, verifier, returnTo and the user to link, for 10 minutes", async () => {
    const { issueOAuthState, readOAuthState } = await load();
    const token = issueOAuthState(STATE, NOW);

    expect(readOAuthState(token, NOW)).toEqual(STATE);
    expect(readOAuthState(token, NOW + 599_000)).not.toBeNull();
    expect(readOAuthState(token, NOW + 600_000)).toBeNull();
  });

  it.each([
    ["state", (p: Record<string, unknown>) => (p.state = "x".repeat(43))],
    ["user to link", (p: Record<string, unknown>) => (p.link = "someone-else")],
    ["expiry", (p: Record<string, unknown>) => (p.exp = Number(p.exp) + 600)],
  ])("rejects a changed %s", async (_field, change) => {
    const { issueOAuthState, readOAuthState } = await load();
    expect(readOAuthState(tamper(issueOAuthState(STATE, NOW), change), NOW)).toBeNull();
  });

  it.each(["", "abc", "a.b.c", ".", "e30.", "not base64!.sig"])("rejects garbage %j", async (token) => {
    const { readOAuthState } = await load();
    expect(readOAuthState(token, NOW)).toBeNull();
  });

  it("rejects a token signed with another secret", async () => {
    const { issueOAuthState } = await load();
    const token = issueOAuthState(STATE, NOW);
    vi.stubEnv("PONGHUB_AUTH_SECRET", "rotated");
    const { readOAuthState } = await load();
    expect(readOAuthState(token, NOW)).toBeNull();
  });

  it("is never a shared-code token, and a shared-code token never state", async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      const { generateAuthToken, isTokenValid, issueOAuthState, readOAuthState } = await load();
      expect(readOAuthState(generateAuthToken(), NOW)).toBeNull();
      expect(isTokenValid(issueOAuthState(STATE, NOW))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses to sign with only the shared code: everyone knows it (#280)", async () => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    const { issueOAuthState, readOAuthState } = await load();

    expect(() => issueOAuthState(STATE, NOW)).toThrow("Set PONGHUB_AUTH_SECRET to sign GitHub sign-in state");
    expect(readOAuthState("e30.c2ln", NOW)).toBeNull();
  });
});
