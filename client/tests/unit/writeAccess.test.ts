import { describe, expect, it } from "vitest";
import { decideWrite, writeHeaders, type WriteState } from "@/components/auth/writeAccess";
import type { AccountUser } from "@/components/auth/accountApi";

// What a write does before it's sent (#267): go ahead with the right
// credentials, ask the user to sign in, or say which role it needs.

const TOKEN = "code-token";
const member = (leagueId: string, role: "member" | "admin" = "member") => ({ leagueId, name: `League ${leagueId}`, role });
const user = (overrides: Partial<AccountUser> = {}): AccountUser => ({
  id: "u1",
  name: "Ada",
  email: "ada@example.com",
  siteAdmin: false,
  memberships: [],
  ...overrides,
});
const state = (overrides: Partial<WriteState> = {}): WriteState => ({
  accounts: true,
  codeRequired: true,
  token: null,
  user: null,
  leagueId: null,
  ...overrides,
});

describe("with the accounts toggle off", () => {
  const off = (overrides: Partial<WriteState> = {}) => state({ accounts: false, ...overrides });

  it("asks for the access code until there is one, then sends it", () => {
    expect(decideWrite(off(), "player.create")).toEqual({ kind: "signIn", tab: "code" });
    expect(decideWrite(off({ token: TOKEN }), "player.create")).toEqual({ kind: "allowed" });
    expect(writeHeaders(off({ token: TOKEN }))).toEqual({ "X-Ponghub-Token": TOKEN });
  });

  it("lets every write through when the server asks for no code", () => {
    expect(decideWrite(off({ codeRequired: false }), "player.create")).toEqual({ kind: "allowed" });
    expect(writeHeaders(off({ codeRequired: false, token: TOKEN }))).toEqual({});
  });
});

describe("with the accounts toggle on", () => {
  it("sends a signed-in member's writes with the session cookie alone, inside their league", () => {
    const s = state({ user: user({ memberships: [member("k7f2")] }), leagueId: "k7f2" });
    expect(decideWrite(s, "match.record")).toEqual({ kind: "allowed" });
    expect(writeHeaders(s)).toEqual({});
  });

  it("never sends the access code inside another league, where it can't write", () => {
    const s = state({ user: user({ memberships: [member("k7f2")] }), leagueId: "k7f2", token: TOKEN });
    expect(writeHeaders(s)).toEqual({});
    expect(decideWrite(state({ leagueId: "k7f2", token: TOKEN }), "match.record")).toEqual({ kind: "signIn", tab: "account" });
  });

  it("says which role a write needs when the signed-in user doesn't have it", () => {
    const s = state({ user: user({ memberships: [member("k7f2")] }), leagueId: "k7f2" });
    expect(decideWrite(s, "player.create")).toEqual({ kind: "refused", message: "Only league admins can do that" });
    const outsider = state({ user: user({ memberships: [member("zz99")] }), leagueId: "k7f2" });
    expect(decideWrite(outsider, "match.record")).toEqual({ kind: "refused", message: "Only members of this league can do that" });
  });

  it("lets a league's admins and site admins manage it", () => {
    expect(decideWrite(state({ user: user({ memberships: [member("k7f2", "admin")] }), leagueId: "k7f2" }), "player.create")).toEqual({ kind: "allowed" });
    expect(decideWrite(state({ user: user({ siteAdmin: true }), leagueId: "k7f2" }), "tournament.delete")).toEqual({ kind: "allowed" });
  });

  it("asks a signed-out user to sign in to an account inside another league, and offers the code in the legacy league", () => {
    expect(decideWrite(state({ leagueId: "k7f2" }), "match.record")).toEqual({ kind: "signIn", tab: "account" });
    expect(decideWrite(state({ leagueId: null }), "match.record")).toEqual({ kind: "signIn", tab: "code" });
    expect(decideWrite(state({ leagueId: "legacy" }), "match.record")).toEqual({ kind: "signIn", tab: "code" });
  });

  it("uses the access code in the legacy league, where it acts as an admin, even next to an account", () => {
    const s = state({ user: user({ memberships: [member("legacy")] }), leagueId: null, token: TOKEN });
    expect(decideWrite(s, "player.create")).toEqual({ kind: "allowed" });
    expect(writeHeaders(s)).toEqual({ "X-Ponghub-Token": TOKEN });
    expect(writeHeaders(state({ leagueId: "legacy", token: TOKEN }))).toEqual({ "X-Ponghub-Token": TOKEN });
  });

  it("reads the old URLs as the legacy league for the user's role", () => {
    const s = state({ user: user({ memberships: [member("legacy")] }), leagueId: null });
    expect(decideWrite(s, "match.record")).toEqual({ kind: "allowed" });
    expect(decideWrite(s, "match.delete")).toEqual({ kind: "refused", message: "Only league admins can do that" });
    expect(writeHeaders(s)).toEqual({});
  });
});
