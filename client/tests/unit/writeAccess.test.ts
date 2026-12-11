import { describe, expect, it } from "vitest";
import { decideWrite, writeHeaders, type WriteState } from "@/components/auth/writeAccess";
import type { AccountUser } from "@/components/auth/accountApi";

// What a write does before it's sent (#267): go ahead with the right
// credentials, ask the user to sign in, or say which role it needs.

const TOKEN = "code-token";
const member = (slug: string, role: "member" | "admin" = "member") => ({ groupId: `id-${slug}`, slug, name: slug, role });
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
  slug: null,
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
  it("sends a signed-in member's writes with the session cookie alone, inside their group", () => {
    const s = state({ user: user({ memberships: [member("scranton")] }), slug: "scranton" });
    expect(decideWrite(s, "match.record")).toEqual({ kind: "allowed" });
    expect(writeHeaders(s)).toEqual({});
  });

  it("never sends the access code inside another group, where it can't write", () => {
    const s = state({ user: user({ memberships: [member("scranton")] }), slug: "scranton", token: TOKEN });
    expect(writeHeaders(s)).toEqual({});
    expect(decideWrite(state({ slug: "scranton", token: TOKEN }), "match.record")).toEqual({ kind: "signIn", tab: "account" });
  });

  it("says which role a write needs when the signed-in user doesn't have it", () => {
    const s = state({ user: user({ memberships: [member("scranton")] }), slug: "scranton" });
    expect(decideWrite(s, "player.create")).toEqual({ kind: "refused", message: "Only group admins can do that" });
    const outsider = state({ user: user({ memberships: [member("stamford")] }), slug: "scranton" });
    expect(decideWrite(outsider, "match.record")).toEqual({ kind: "refused", message: "Only members of this group can do that" });
  });

  it("lets a group's admins and site admins manage it", () => {
    expect(decideWrite(state({ user: user({ memberships: [member("scranton", "admin")] }), slug: "scranton" }), "player.create")).toEqual({ kind: "allowed" });
    expect(decideWrite(state({ user: user({ siteAdmin: true }), slug: "scranton" }), "tournament.delete")).toEqual({ kind: "allowed" });
  });

  it("asks a signed-out user to sign in to an account inside a group, and offers the code in the office group", () => {
    expect(decideWrite(state({ slug: "scranton" }), "match.record")).toEqual({ kind: "signIn", tab: "account" });
    expect(decideWrite(state({ slug: null }), "match.record")).toEqual({ kind: "signIn", tab: "code" });
    expect(decideWrite(state({ slug: "office" }), "match.record")).toEqual({ kind: "signIn", tab: "code" });
  });

  it("uses the access code in the office group, where it acts as an admin, even next to an account", () => {
    const s = state({ user: user({ memberships: [member("office")] }), slug: null, token: TOKEN });
    expect(decideWrite(s, "player.create")).toEqual({ kind: "allowed" });
    expect(writeHeaders(s)).toEqual({ "X-Ponghub-Token": TOKEN });
    expect(writeHeaders(state({ slug: "office", token: TOKEN }))).toEqual({ "X-Ponghub-Token": TOKEN });
  });

  it("reads the old URLs as the office group for the user's role", () => {
    const s = state({ user: user({ memberships: [member("office")] }), slug: null });
    expect(decideWrite(s, "match.record")).toEqual({ kind: "allowed" });
    expect(decideWrite(s, "match.delete")).toEqual({ kind: "refused", message: "Only group admins can do that" });
    expect(writeHeaders(s)).toEqual({});
  });
});
