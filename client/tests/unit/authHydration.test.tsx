// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Suspense, act, startTransition, use, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { AuthProvider, useAuth } from "@/components/auth/AuthContext";
import { AccountProvider, useAccount } from "@/components/auth/AccountContext";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// #386: a page streams in through a Suspense boundary (the Leaderboard's
// loading.tsx), which React reveals a moment after its content has arrived.
// Until then the boundary can't hydrate, and if a context value above it
// changes in that time, React drops the streamed HTML and renders the page on
// the client instead. The streamed copy then stays in a hidden <div id="S:0">,
// a second copy of the page in the DOM. The sign-in providers wrap every page
// and answer their fetches on load, so loading the sign-in state must leave a
// streaming page alone.

// Tells React this is a test environment that wraps updates in act().
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const never = new Promise<never>(() => {});
let isServerRender = false;

/** On the server it's still loading (it streams later); on the client it renders straight away. */
function Page() {
  if (isServerRender) use(never);
  return <p>Rendered on the client</p>;
}

/** Outside the page, like the header: shows the sign-in state did load. */
function SignInState() {
  const { token } = useAuth();
  const { status, user } = useAccount();
  return <output>{`${status} ${user?.name ?? "nobody"} ${token ?? "no token"}`}</output>;
}

// As Next renders it: the page's loading boundary inside a boundary that has already
// streamed, all inside an element (a boundary at the very root holds back the shell).
const tree = (
  <div>
    <AuthProvider>
      <AccountProvider>
        <SignInState />
        <Suspense fallback={null}>
          <section>
            <Suspense fallback={<p>Loading the page</p>}>
              <Page />
            </Suspense>
          </section>
        </Suspense>
      </AccountProvider>
    </AuthProvider>
  </div>
);

/** The server's first chunk: the shell, with the page's boundary still pending (`<!--$?-->`). */
async function shellHtml(): Promise<string> {
  isServerRender = true;
  const stop = new AbortController();
  const stream = await renderToReadableStream(tree, {
    signal: stop.signal,
    onError: (error) => {
      if (!stop.signal.aborted) throw error;
    },
  });
  const reader = stream.getReader();
  const { value } = await reader.read();
  // Ends the server render, so only the browser's renderer holds the providers from here.
  stop.abort();
  while (!(await reader.read()).done);
  isServerRender = false;
  return new TextDecoder().decode(value);
}

/**
 * What React's $RC script does once the boundary's content has streamed in: the
 * content waits in a hidden <div id="S:0"> and the boundary is marked "$~" until
 * $RV reveals it, from first paint + 300 ms.
 */
function queueReveal(container: HTMLElement) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_COMMENT);
  while (walker.nextNode()) {
    const comment = walker.currentNode as Comment;
    if (comment.data === "$?") comment.data = "$~";
  }
  const segment = document.createElement("div");
  segment.hidden = true;
  segment.id = "S:0";
  segment.innerHTML = "<p>Streamed from the server</p>";
  document.body.append(segment);
}

type Answer = { status: { enabled: boolean }; session: unknown };

/** Holds GET /auth/status and /auth/session until `release` answers them. */
function holdAuthFetches() {
  let release: (answer: Answer) => void = () => {};
  const answered = new Promise<Answer>((resolve) => (release = resolve));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const answer = await answered;
      const body = String(url).endsWith("/auth/status") ? answer.status : answer.session;
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  return release;
}

let root: Root | null = null;

beforeEach(() => {
  resetFeatureToggleCache();
  // The page is still streaming. Once the document has loaded, React gives up on a pending boundary.
  vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetFeatureToggleCache();
  document.body.replaceChildren();
  window.localStorage.clear();
});

/** Hydrates the streamed shell the way Next does, with the reveal queued, then answers the sign-in fetches. */
async function hydrateThenAnswer(answer: Answer) {
  const release = holdAuthFetches();
  const container = document.createElement("div");
  container.innerHTML = await shellHtml();
  queueReveal(container);
  document.body.append(container);

  await act(async () => {
    startTransition(() => {
      root = hydrateRoot(container, tree as ReactNode);
    });
  });
  await act(async () => {
    release(answer);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return container;
}

describe("loading the sign-in state while a page streams in (#386)", () => {
  it("leaves the streamed page to React's reveal when the account session arrives", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "true");
    const container = await hydrateThenAnswer({
      status: { enabled: true },
      session: { user: { id: "u1", name: "Ida", email: "ida@example.com", leagues: [] } },
    });
    expect(container.querySelector("output")?.textContent).toBe("ready Ida no token");
    // Still the server's HTML, waiting for $RV: not a second copy rendered on the client.
    expect(container.querySelector("section")?.textContent).toBe("Loading the page");
  });

  it("leaves the streamed page to React's reveal when the server says the code is off", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "false");
    const container = await hydrateThenAnswer({ status: { enabled: false }, session: null });
    expect(container.querySelector("output")?.textContent).toBe("ready nobody auth-disabled");
    expect(container.querySelector("section")?.textContent).toBe("Loading the page");
  });
});
