// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import AuthLayer from "@/components/auth/AuthLayer";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Back from a GitHub sign-up that took Create account's invite code (#393,
// `github=invite`). The server joined that league, or nothing for a wrong code;
// the session tells which, and the page says why when it joined nothing. The
// server's side is in tests/integration/githubInvite.test.ts.

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const lars = { id: "u1", name: "Lars Scott", email: "lars@github.test", siteAdmin: false };
const harstad = { leagueId: "k7f2", name: "Harstad", role: "member" };

function backFromGitHub(href: string, memberships: unknown[]) {
  window.history.replaceState(null, "", href);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const path = new URL(input instanceof Request ? input.url : String(input), "http://localhost:3000").pathname;
      if (path === "/backend/auth/status") return new Response(JSON.stringify({ enabled: true, methods: ["password", "github"] }));
      if (path === "/backend/auth/session") return new Response(JSON.stringify({ user: { ...lars, memberships } }));
      throw new Error(`unexpected fetch ${path}`);
    }),
  );
  render(
    <AuthLayer>
      <p>page</p>
    </AuthLayer>,
  );
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "true");
  resetFeatureToggleCache();
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetFeatureToggleCache();
});

describe("back from a GitHub sign-up with an invite code", () => {
  it("says signed in when the account joined the league, and takes the mark out of the address", async () => {
    backFromGitHub("/players?github=invite", [harstad]);

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Signed in", expect.objectContaining({ id: "github-return" })));
    expect(toast.error).not.toHaveBeenCalled();
    expect(`${window.location.pathname}${window.location.search}`).toBe("/players");
  });

  it("says why when the code joined no league, and where to enter it again", async () => {
    backFromGitHub("/players?github=invite", []);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Could not join the league", {
        id: "github-return",
        description: "You're signed in. Check the invite code with your league's admin and enter it again under Join a league on the Leaderboard.",
        duration: 10000,
      }),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("doesn't look at leagues after a plain GitHub sign-in", async () => {
    backFromGitHub("/players?github=signin", []);

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Signed in", expect.anything()));
    expect(toast.error).not.toHaveBeenCalled();
  });
});
