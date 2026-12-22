// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AuthLayer from "@/components/auth/AuthLayer";
import PrivacySection from "@/components/settings/PrivacySection";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Settings > Privacy's Delete account (#433) from a session signed in more than
// a day ago (#455): an account without a password can't delete from it (Better
// Auth's freshAge), so the form offers Sign in again instead, as the sign-in
// methods do (#438). An account with a password confirms with it, whatever the
// session's age. The endpoint is tested in tests/integration/deleteAccount.test.ts.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/settings/privacy" }));

const henrik = { id: "u1", name: "Henrik Haugen", email: "henrik@example.com", siteAdmin: false, memberships: [] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const pathOf = (input: string | URL | Request) => new URL(input instanceof Request ? input.url : String(input), "http://localhost:3000").pathname;

// One fetch for the whole file: Better Auth's client keeps the fetch it found when it loaded.
const fetchMock = vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>();
let signedOut = 0;
let deletes = 0;
const HOUR = 60 * 60 * 1000;
/** A session signed in more than a day ago: its freshUntil has passed. */
const STALE = () => new Date(Date.now() - HOUR).toISOString();
const FRESH = () => new Date(Date.now() + HOUR).toISOString();

type Options = { methods: string[]; freshUntil: string | null; remove?: () => Response };

function serve({ methods, freshUntil, remove = () => json({ success: true, message: "User deleted" }) }: Options) {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const routes: Record<string, () => Response> = {
      "/backend/auth/status": () => json({ enabled: true, methods: ["password", "github"] }),
      "/backend/auth/session": () => json({ user: henrik }),
      "/backend/auth/me": () => json({ user: henrik, signInMethods: methods, githubLogin: null, soleAdminOf: [], freshUntil }),
      "/backend/auth/sign-out": () => {
        signedOut += 1;
        return json({ success: true });
      },
      "/backend/auth/delete-user": () => {
        deletes += 1;
        return remove();
      },
    };
    const route = routes[pathOf(input)];
    if (!route) throw new Error(`unexpected fetch ${pathOf(input)}`);
    return route();
  });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "true");
  resetFeatureToggleCache();
  vi.stubGlobal("fetch", fetchMock);
  signedOut = 0;
  deletes = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetFeatureToggleCache();
});

/** The Delete account form, once /auth/me has answered. */
async function deleteForm() {
  render(
    <AuthLayer>
      <PrivacySection />
    </AuthLayer>,
  );
  const heading = await screen.findByRole("heading", { name: "Delete account" });
  return heading.closest("form")!;
}

describe("Delete account from an old session (#455)", () => {
  it("offers Sign in again instead of Delete for an account without a password, before anything is typed", async () => {
    serve({ methods: ["github"], freshUntil: STALE() });
    const form = await deleteForm();

    expect(form).toHaveTextContent("You signed in more than a day ago. Sign in again to delete your account.");
    expect(within(form).getByRole("button", { name: "Sign in again" })).toBeInTheDocument();
    expect(within(form).queryByRole("button", { name: "Delete account" })).toBeNull();
    expect(within(form).queryByRole("textbox")).toBeNull();
    expect(deletes).toBe(0);
  });

  it("Sign in again signs out of this session and opens the sign-in dialog with the account's email", async () => {
    serve({ methods: ["github"], freshUntil: STALE() });
    const form = await deleteForm();

    fireEvent.click(within(form).getByRole("button", { name: "Sign in again" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Sign in again to continue. You'll come back to this page.");
    expect(within(dialog).getByLabelText("Email")).toHaveValue("henrik@example.com");
    expect(signedOut).toBe(1);
    expect(deletes).toBe(0);
  });

  it("turns into the Sign in again offer when Better Auth answers SESSION_EXPIRED anyway", async () => {
    serve({
      methods: ["github"],
      freshUntil: FRESH(),
      remove: () => json({ code: "SESSION_EXPIRED", message: "Session expired. Re-authenticate to perform this action." }, 400),
    });
    const form = await deleteForm();

    fireEvent.change(within(form).getByLabelText("Type Henrik Haugen to confirm"), { target: { value: "Henrik Haugen" } });
    fireEvent.click(within(form).getByRole("button", { name: "Delete account" }));

    const again = await screen.findByRole("button", { name: "Sign in again" });
    const offer = screen.getByRole("heading", { name: "Delete account" }).closest("form")!;
    expect(offer).toHaveTextContent("You signed in more than a day ago. Sign in again to delete your account.");
    expect(within(offer).queryByRole("textbox")).toBeNull();
    await waitFor(() => expect(again).toHaveFocus());
    expect(within(offer).queryByRole("alert")).toBeNull();
    expect(deletes).toBe(1);
  });

  it("asks an account with a password for it, whatever the session's age", async () => {
    serve({ methods: ["password", "github"], freshUntil: STALE() });
    const form = await deleteForm();

    expect(within(form).getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(within(form).getByRole("button", { name: "Delete account" })).toBeInTheDocument();
    expect(within(form).queryByRole("button", { name: "Sign in again" })).toBeNull();
    expect(form).not.toHaveTextContent("more than a day ago");
  });

  it("asks an account without a password to type its name from a session signed in today", async () => {
    serve({ methods: ["github"], freshUntil: FRESH() });
    const form = await deleteForm();

    expect(within(form).getByLabelText("Type Henrik Haugen to confirm")).toBeInTheDocument();
    expect(within(form).queryByRole("button", { name: "Sign in again" })).toBeNull();
  });
});
