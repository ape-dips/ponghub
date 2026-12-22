// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AuthLayer from "@/components/auth/AuthLayer";
import { SignInMethods } from "@/components/settings/SignInMethods";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Settings > Profile's sign-in methods (#361) with every provider set up, which
// the e2e server has none of: the rows, Disconnect with its confirm, the last
// method kept with its reason, and Microsoft's plain refusal. The endpoints are
// tested in tests/integration/signInMethods.test.ts.

const henrik = { id: "u1", name: "Henrik Haugen", email: "henrik@example.com", siteAdmin: false, memberships: [] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const pathOf = (input: string | URL | Request) => new URL(input instanceof Request ? input.url : String(input), "http://localhost:3000").pathname;

type Account = { id: string; providerId: string };
const ALL = ["password", "google", "microsoft", "github"];

// One fetch for the whole file: Better Auth's client keeps the fetch it found when it loaded.
const fetchMock = vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>();
const unlinked: unknown[] = [];
let signedOut = 0;
const HOUR = 60 * 60 * 1000;
/** A session signed in more than a day ago: its freshUntil has passed (#438). */
const STALE = () => new Date(Date.now() - HOUR).toISOString();

type Options = { methods?: string[]; unlink?: () => Response; freshUntil?: string | null };

function serve(accounts: Account[], { methods = ALL, unlink = () => json({ status: true }), freshUntil = null }: Options = {}) {
  let listed = [...accounts];
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const routes: Record<string, () => Response> = {
      "/backend/auth/status": () => json({ enabled: true, methods }),
      "/backend/auth/session": () => json({ user: henrik }),
      "/backend/auth/me": () => json({ user: henrik, signInMethods: [], githubLogin: "henrikh", soleAdminOf: [], freshUntil }),
      "/backend/auth/sign-out": () => {
        signedOut += 1;
        return json({ success: true });
      },
      "/backend/auth/list-accounts": () => json(listed.map((a) => ({ ...a, accountId: "x", userId: "u1", scopes: [] }))),
      "/backend/auth/unlink-account": () => {
        const body = JSON.parse(String(input instanceof Request ? "" : init?.body)) as { accountId: string };
        unlinked.push(body);
        const answer = unlink();
        if (answer.ok) listed = listed.filter((a) => a.id !== body.accountId);
        return answer;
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
  unlinked.length = 0;
  signedOut = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetFeatureToggleCache();
});

const show = async () => {
  render(
    <AuthLayer>
      <SignInMethods />
    </AuthLayer>,
  );
  return screen.findByRole("list");
};
const rowOf = (list: HTMLElement, name: string) => within(list).getByText(name, { selector: "span" }).closest("li")!;

describe("the sign-in methods list", () => {
  it("shows the password and every provider set up, each with Connect or Disconnect", async () => {
    serve([
      { id: "a-cred", providerId: "credential" },
      { id: "a-gh", providerId: "github" },
    ]);
    const list = await show();

    expect(within(list).getAllByRole("listitem").map((row) => row.querySelector("span")!.textContent)).toEqual(["Password", "Google", "Microsoft", "GitHub"]);
    expect(rowOf(list, "Password")).toHaveTextContent("Added");
    expect(within(rowOf(list, "Password")).getByRole("button", { name: "Remove password" })).toBeEnabled();
    expect(within(rowOf(list, "Google")).getByRole("button", { name: "Connect Google" })).toBeVisible();
    expect(rowOf(list, "GitHub")).toHaveTextContent("Connected as henrikh");
    expect(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect GitHub" })).not.toHaveAttribute("aria-disabled");
  });

  it("says plainly that Microsoft can't be connected, with no button", async () => {
    serve([{ id: "a-cred", providerId: "credential" }]);
    const microsoft = rowOf(await show(), "Microsoft");

    expect(microsoft).toHaveTextContent("Not connected");
    expect(microsoft).toHaveTextContent("Microsoft sign-in works only for accounts made with Microsoft.");
    expect(within(microsoft).queryByRole("button")).toBeNull();
  });

  it("keeps the only method, and the button says why", async () => {
    serve([{ id: "a-gh", providerId: "github" }], { methods: ["password", "github"] });
    const github = rowOf(await show(), "GitHub");
    const button = within(github).getByRole("button", { name: "Disconnect GitHub" });

    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAccessibleDescription("GitHub is your only way to sign in, so it stays connected.");
    fireEvent.click(button);
    expect(within(github).queryByRole("group")).toBeNull();
  });

  it("disconnects after asking, naming what's left to sign in with", async () => {
    serve([
      { id: "a-cred", providerId: "credential" },
      { id: "a-g", providerId: "google" },
      { id: "a-gh", providerId: "github" },
    ]);
    const list = await show();

    fireEvent.click(within(rowOf(list, "Google")).getByRole("button", { name: "Disconnect Google" }));
    const confirm = within(rowOf(list, "Google")).getByRole("group", { name: "Disconnect" });
    expect(confirm).toHaveTextContent("Disconnect Google? You'll sign in with your password or GitHub.");
    fireEvent.click(within(confirm).getByRole("button", { name: "Disconnect" }));

    expect(await screen.findByText("Google disconnected")).toBeVisible();
    expect(unlinked).toEqual([{ accountId: "a-g" }]);
    const connect = within(rowOf(list, "Google")).getByRole("button", { name: "Connect Google" });
    expect(connect).toBeVisible();
    // Focus stays on the row, next to the status, not back at the top of the page.
    await waitFor(() => expect(connect).toHaveFocus());
  });

  it("says why Better Auth refused, and the method stays", async () => {
    serve(
      [
        { id: "a-cred", providerId: "credential" },
        { id: "a-gh", providerId: "github" },
      ],
      { unlink: () => json({ code: "ACCOUNT_NOT_FOUND", message: "Account not found" }, 400) },
    );
    const list = await show();

    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect GitHub" }));
    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect" }));

    expect(await screen.findByText("Could not disconnect GitHub. It's no longer connected. Reload the page.")).toBeVisible();
    expect(rowOf(list, "GitHub")).toHaveTextContent("Connected as henrikh");
  });
});

describe("from a session signed in more than a day ago (#438)", () => {
  const both = [
    { id: "a-cred", providerId: "credential" },
    { id: "a-gh", providerId: "github" },
  ];

  it("asks to sign in again before disconnecting, and disconnects nothing", async () => {
    serve(both, { freshUntil: STALE() });
    const list = await show();

    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect GitHub" }));

    const confirm = within(rowOf(list, "GitHub")).getByRole("group", { name: "Sign in again" });
    expect(confirm).toHaveTextContent("You signed in more than a day ago. Sign in again to disconnect GitHub.");
    expect(within(confirm).queryByRole("button", { name: "Disconnect" })).toBeNull();
    expect(unlinked).toEqual([]);
  });

  it("says the same before removing the password", async () => {
    serve(both, { freshUntil: STALE() });
    const list = await show();

    fireEvent.click(within(rowOf(list, "Password")).getByRole("button", { name: "Remove password" }));

    expect(within(rowOf(list, "Password")).getByRole("group", { name: "Sign in again" })).toHaveTextContent(
      "You signed in more than a day ago. Sign in again to remove your password.",
    );
  });

  it("Sign in again signs out of this session and opens the sign-in dialog, saying why", async () => {
    serve(both, { freshUntil: STALE() });
    const list = await show();

    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect GitHub" }));
    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Sign in again" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Sign in again to continue. You'll come back to this page.");
    // The account it was signed in as: only the password is left to type.
    expect(within(dialog).getByLabelText("Email")).toHaveValue("henrik@example.com");
    await waitFor(() => expect(within(dialog).getByLabelText("Password", { selector: "input" })).toHaveFocus());
    expect(signedOut).toBe(1);
    expect(unlinked).toEqual([]);
  });

  it("a session still within the day disconnects as before", async () => {
    serve(both, { freshUntil: new Date(Date.now() + HOUR).toISOString() });
    const list = await show();

    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect GitHub" }));
    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect" }));

    expect(await screen.findByText("GitHub disconnected")).toBeVisible();
  });

  it("turns the confirm into Sign in again when Better Auth finds the session too old after all", async () => {
    serve(both, { unlink: () => json({ code: "SESSION_NOT_FRESH", message: "Session is not fresh" }, 403) });
    const list = await show();

    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect GitHub" }));
    fireEvent.click(within(rowOf(list, "GitHub")).getByRole("button", { name: "Disconnect" }));

    const confirm = await within(rowOf(list, "GitHub")).findByRole("group", { name: "Sign in again" });
    expect(confirm).toHaveTextContent("You signed in more than a day ago. Sign in again to disconnect GitHub.");
    expect(rowOf(list, "GitHub")).toHaveTextContent("Connected as henrikh");
  });
});
