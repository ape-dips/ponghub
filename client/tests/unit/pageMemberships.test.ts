import { beforeEach, describe, expect, it, vi } from "vitest";

// The leagues a page reads from the session while it renders (#476).

const state = vi.hoisted(() => ({
  available: true,
  user: null as { id: string } | null,
  memberships: [] as { leagueId: string; name: string; role: string; playerId?: number }[],
  headersRead: 0,
  cookieSeen: null as string | null,
  fail: false,
}));

vi.mock("next/headers", () => ({
  headers: async () => {
    state.headersRead++;
    return new Headers({ cookie: "better-auth.session_token=abc" });
  },
}));
vi.mock("@/lib/server/accounts/session", () => ({
  accountsAvailable: () => state.available,
  currentUser: async (request: Request) => {
    state.cookieSeen = request.headers.get("cookie");
    if (state.fail) throw new Error("database down");
    return state.user;
  },
}));
vi.mock("@/lib/server/groupService", () => ({
  GroupService: class {
    async sessionUser() {
      return { memberships: state.memberships };
    }
  },
}));

import { pageMemberships } from "@/lib/server/accounts/pageSession";

beforeEach(() => {
  Object.assign(state, { available: true, user: null, memberships: [], headersRead: 0, cookieSeen: null, fail: false });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("pageMemberships", () => {
  it("reads nothing with accounts off", async () => {
    state.available = false;
    expect(await pageMemberships()).toBeNull();
    expect(state.headersRead).toBe(0);
  });

  it("is null for someone signed out", async () => {
    expect(await pageMemberships()).toBeNull();
  });

  it("hands the request's cookie to the session and answers the user's leagues with their players", async () => {
    state.user = { id: "u1" };
    state.memberships = [
      { leagueId: "oslo1", name: "Oslo", role: "member", playerId: 4 },
      { leagueId: "legacy", name: "Tromsø", role: "admin" },
    ];
    expect(await pageMemberships()).toEqual([{ leagueId: "oslo1", playerId: 4 }, { leagueId: "legacy" }]);
    expect(state.cookieSeen).toBe("better-auth.session_token=abc");
  });

  it("is null, and logs, when the session can't be read", async () => {
    state.fail = true;
    expect(await pageMemberships()).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });
});
