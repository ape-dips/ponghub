// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AuthLayer from "@/components/auth/AuthLayer";
import AuthControls from "@/components/AuthControls";
import { useAuth } from "@/components/auth/AuthContext";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// The header control and the sign-in dialog, with the `accounts` toggle off
// (the access-code UI production has) and on (#267). e2e covers the real flows.

const henrik = { id: "u1", name: "Henrik Haugen", email: "henrik@example.com" };

type Routes = Record<string, (init?: RequestInit) => Response>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** The path a request goes to: our own calls pass one, Better Auth's client a full URL. */
const pathOf = (input: string | URL | Request) => {
  const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost:3000");
  return `${url.pathname}${url.search}`;
};

// One fetch for the whole file: Better Auth's client keeps the fetch it found
// when it loaded, so each test changes what this one answers instead.
const fetchMock = vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>();

function serve(routes: Routes) {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const handler = routes[pathOf(input)];
    if (!handler) throw new Error(`unexpected fetch ${pathOf(input)}`);
    return handler(init);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function GateButton() {
  const { openLogin } = useAuth();
  return (
    <button type="button" onClick={openLogin}>
      Record
    </button>
  );
}

const renderShell = () =>
  render(
    <AuthLayer>
      <AuthControls />
      <GateButton />
    </AuthLayer>,
  );

const toggle = (value: string | undefined) => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", value);
  resetFeatureToggleCache();
};

beforeEach(() => window.localStorage.clear());

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetFeatureToggleCache();
});

describe("with the accounts toggle off", () => {
  it("is the access-code dialog, and never asks for the account session", async () => {
    toggle(undefined);
    const fetch = serve({ "/backend/auth/status": () => json({ enabled: true }) });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Enter access code" });
    expect(within(dialog).getByLabelText("Access code")).toBeInTheDocument();
    expect(within(dialog).queryByRole("tab")).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Email")).not.toBeInTheDocument();
    expect(fetch.mock.calls.map(([url]) => url)).not.toContain("/backend/auth/session");
  });
});

describe("with the accounts toggle on", () => {
  beforeEach(() => toggle("true"));

  it("opens on the account tab from the header's Sign in", async () => {
    serve({ "/backend/auth/status": () => json({ enabled: true }), "/backend/auth/session": () => json({ user: null }) });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    expect(within(dialog).getByRole("tab", { name: "Account" })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog).getByLabelText("Email")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Password")).toBeInTheDocument();
  });

  it("opens on the access code from a write gate, which is what records matches", async () => {
    serve({ "/backend/auth/status": () => json({ enabled: true }), "/backend/auth/session": () => json({ user: null }) });
    renderShell();

    fireEvent.click(screen.getByRole("button", { name: "Record" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    expect(within(dialog).getByRole("tab", { name: "Access code" })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog).getByLabelText("Access code", { selector: "input" })).toBeInTheDocument();
  });

  it("switches to creating an account", async () => {
    serve({ "/backend/auth/status": () => json({ enabled: true }), "/backend/auth/session": () => json({ user: null }) });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("dialog", { name: "Create account" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Name")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
  });

  it("shows the signed-in account's name in the header", async () => {
    serve({ "/backend/auth/status": () => json({ enabled: true }), "/backend/auth/session": () => json({ user: henrik }) });
    renderShell();

    // One trigger per layout: the dropdown from lg, the sheet below it.
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Henrik Haugen" })).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("shows a GitHub account, which has no email, as signed in (#268)", async () => {
    serve({
      "/backend/auth/status": () => json({ enabled: true }),
      "/backend/auth/session": () => json({ user: { id: "u2", name: "Lars Scott", email: null } }),
    });
    renderShell();

    await waitFor(() => expect(screen.getAllByRole("button", { name: "Lars Scott" })).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("signs in with email and password", async () => {
    // Better Auth signs in (#355), then the session gives the user and their leagues.
    let signedIn = false;
    const fetch = serve({
      "/backend/auth/status": () => json({ enabled: true }),
      "/backend/auth/session": () => json({ user: signedIn ? henrik : null }),
      "/backend/auth/sign-in/email": () => {
        signedIn = true;
        return json({ redirect: false, token: "t", user: henrik });
      },
    });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: "henrik@example.com" } });
    fireEvent.change(within(dialog).getByLabelText("Password"), { target: { value: "secret-pass" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getAllByRole("button", { name: "Henrik Haugen" })).toHaveLength(2);
    expect(fetch.mock.calls.map(([input]) => pathOf(input))).toContain("/backend/auth/sign-in/email");
    expect(window.localStorage.length).toBe(0);
  });

  it("offers no GitHub sign-in where the server hasn't set it up (previews)", async () => {
    serve({ "/backend/auth/status": () => json({ enabled: true, methods: ["password"] }), "/backend/auth/session": () => json({ user: null }) });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    await waitFor(() => expect(within(dialog).getByLabelText("Email")).toBeInTheDocument());
    expect(within(dialog).queryByRole("button", { name: "Continue with GitHub" })).not.toBeInTheDocument();
  });

  it("links to the privacy page where the provider buttons are, and closes the dialog on the way (#422)", async () => {
    serve({ "/backend/auth/status": () => json({ enabled: true, methods: ["password", "google"] }), "/backend/auth/session": () => json({ user: null }) });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    await within(dialog).findByRole("button", { name: "Continue with Google" });
    const link = within(dialog).getByRole("link", { name: "What PongHub stores about you" });
    expect(link).toHaveAttribute("href", "/privacy");

    fireEvent.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows no privacy link without provider buttons", async () => {
    serve({ "/backend/auth/status": () => json({ enabled: true, methods: ["password"] }), "/backend/auth/session": () => json({ user: null }) });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    await waitFor(() => expect(within(dialog).getByLabelText("Email")).toBeInTheDocument());
    expect(within(dialog).queryByRole("link", { name: "What PongHub stores about you" })).not.toBeInTheDocument();
  });

  it("signs in with GitHub through Better Auth, back to this page (#359)", async () => {
    window.history.replaceState(null, "", "/players?season=2");
    let started: unknown = null;
    serve({
      "/backend/auth/status": () => json({ enabled: true, methods: ["password", "github"] }),
      "/backend/auth/session": () => json({ user: null }),
      // redirect: false keeps jsdom on the page; the real answer sends the browser to GitHub.
      "/backend/auth/sign-in/social": (init) => {
        started = JSON.parse(String(init?.body));
        return json({ url: "https://github.com/login/oauth/authorize", redirect: false });
      },
    });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    fireEvent.click(await within(dialog).findByRole("button", { name: "Continue with GitHub" }));

    await waitFor(() =>
      expect(started).toEqual({
        provider: "github",
        callbackURL: "/players?season=2&github=signin",
        errorCallbackURL: "/players?season=2&github=signin",
        newUserCallbackURL: "/players?season=2&github=new",
      }),
    );
  });

  it("shows the GitHub button with the dialog, from the status the page already read", async () => {
    const fetch = serve({
      "/backend/auth/status": () => json({ enabled: true, methods: ["password", "github"] }),
      "/backend/auth/session": () => json({ user: null }),
    });
    renderShell();
    await waitFor(() => expect(fetch.mock.calls.map(([input]) => pathOf(input))).toContain("/backend/auth/status"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument());
    const before = fetch.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });

    expect(within(dialog).getByRole("button", { name: "Continue with GitHub" })).toBeInTheDocument();
    expect(fetch.mock.calls.slice(before).map(([input]) => pathOf(input))).not.toContain("/backend/auth/status");
  });

  it("sends the invite code typed in Create account with GitHub, and no hint under the button (#393)", async () => {
    window.history.replaceState(null, "", "/players");
    let started: unknown = null;
    serve({
      "/backend/auth/status": () => json({ enabled: true, methods: ["password", "github"] }),
      "/backend/auth/session": () => json({ user: null }),
      "/backend/auth/sign-in/social": (init) => {
        started = JSON.parse(String(init?.body));
        return json({ url: "https://github.com/login/oauth/authorize", redirect: false });
      },
    });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create account" }));
    fireEvent.change(await within(dialog).findByLabelText("Invite code"), { target: { value: "k7f2-abcd" } });
    const github = within(dialog).getByRole("button", { name: "Continue with GitHub" });
    expect(github).not.toHaveAccessibleDescription();
    fireEvent.click(github);

    await waitFor(() =>
      expect(started).toEqual({
        provider: "github",
        callbackURL: "/players?github=signin",
        errorCallbackURL: "/players?github=signin",
        newUserCallbackURL: "/players?github=invite",
        additionalData: { inviteCode: "k7f2-abcd" },
      }),
    );
  });

  it("shows one button per configured provider, Google, Microsoft, GitHub, and signs in with the one pressed (#360)", async () => {
    window.history.replaceState(null, "", "/players");
    let started: unknown = null;
    serve({
      "/backend/auth/status": () => json({ enabled: true, methods: ["password", "github", "microsoft", "google"] }),
      "/backend/auth/session": () => json({ user: null }),
      "/backend/auth/sign-in/social": (init) => {
        started = JSON.parse(String(init?.body));
        return json({ url: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", redirect: false });
      },
    });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    await within(dialog).findByRole("button", { name: "Continue with Google" });
    const names = within(dialog).getAllByRole("button", { name: /^Continue with / }).map((button) => button.textContent);
    expect(names).toEqual(["Continue with Google", "Continue with Microsoft", "Continue with GitHub"]);

    fireEvent.click(within(dialog).getByRole("button", { name: "Continue with Microsoft" }));
    await waitFor(() =>
      expect(started).toEqual({
        provider: "microsoft",
        callbackURL: "/players?microsoft=signin",
        errorCallbackURL: "/players?microsoft=signin",
        newUserCallbackURL: "/players?microsoft=new",
      }),
    );
    const opening = within(dialog).getByRole("button", { name: "Opening Microsoft…" });
    expect(opening.querySelector("svg")?.getAttribute("class")).toContain("motion-safe:animate-spin");
  });

  it("wakes the dialog up again when the browser comes Back from the provider to a page it kept (#360)", async () => {
    window.history.replaceState(null, "", "/players");
    serve({
      "/backend/auth/status": () => json({ enabled: true, methods: ["password", "google"] }),
      "/backend/auth/session": () => json({ user: null }),
      "/backend/auth/sign-in/social": () => json({ url: "https://accounts.google.com/o/oauth2/v2/auth", redirect: false }),
    });
    renderShell();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in" });
    fireEvent.click(await within(dialog).findByRole("button", { name: "Continue with Google" }));
    await within(dialog).findByRole("button", { name: "Opening Google…" });

    const back = new Event("pageshow");
    Object.defineProperty(back, "persisted", { value: true });
    act(() => void window.dispatchEvent(back));

    const google = await within(dialog).findByRole("button", { name: "Continue with Google" });
    expect(google).not.toHaveAttribute("aria-disabled");
    expect(within(dialog).getByLabelText("Email")).not.toHaveAttribute("readonly");
  });

  it("takes GitHub's error out of the address it came back to", async () => {
    window.history.replaceState(null, "", "/players?season=2&github=signin&error=account_not_linked");
    serve({ "/backend/auth/status": () => json({ enabled: true }), "/backend/auth/session": () => json({ user: null }) });
    renderShell();

    await waitFor(() => expect(`${window.location.pathname}${window.location.search}`).toBe("/players?season=2"));
  });
});
