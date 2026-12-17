import type { APIResponse, Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";

// Security headers (#362): a nonce-based CSP on pages (proxy.ts), a locked-down
// one on API routes, and the static headers on everything (next.config.ts).

// Chromium's fake microphone, for the voice recorder below.
test.use({
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const expectStaticHeaders = (response: APIResponse) => {
  const headers = response.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  // The voice recorder (/match/voice) needs the microphone, on our own origin only.
  expect(headers["permissions-policy"]).toContain("microphone=(self)");
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["permissions-policy"]).toContain("geolocation=()");
};

const directive = (csp: string, name: string) =>
  csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d === name || d.startsWith(`${name} `));

const nonceOf = (csp: string) => /'nonce-([^']+)'/.exec(directive(csp, "script-src") ?? "")?.[1];

/** Collects every CSP violation the page reports, from the event and the console. */
const watchViolations = async (page: Page) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) violations.push(message.text());
  });
  await page.exposeFunction("__reportCspViolation", (text: string) => violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const report = (window as unknown as { __reportCspViolation: (text: string) => void }).__reportCspViolation;
      void report(`${event.violatedDirective} blocked ${event.blockedURI}`);
    });
  });
  return violations;
};

test.describe("security headers", () => {
  test("a page gets a fresh nonce-based CSP and the static headers", async ({ request }) => {
    const first = await request.get("/");
    await expect(first).toBeOK();
    expectStaticHeaders(first);

    const csp = first.headers()["content-security-policy"];
    expect(directive(csp, "default-src")).toBe("default-src 'self'");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "base-uri")).toBe("base-uri 'self'");
    expect(directive(csp, "form-action")).toBe("form-action 'self'");
    expect(directive(csp, "script-src")).toContain("'strict-dynamic'");
    expect(directive(csp, "script-src")).not.toContain("'unsafe-inline'");

    // A new nonce on every request, and Next.js puts it on the page's scripts.
    const nonce = nonceOf(csp);
    expect(nonce).toMatch(/^[A-Za-z0-9+/=]{16,}$/);
    expect(await first.text()).toContain(`nonce="${nonce}"`);
    const second = await request.get("/");
    expect(nonceOf(second.headers()["content-security-policy"])).not.toBe(nonce);
  });

  test("an API route gets a CSP that allows nothing and the static headers", async ({ request }) => {
    const response = await request.get("/backend/players");
    await expect(response).toBeOK();
    expectStaticHeaders(response);
    const csp = response.headers()["content-security-policy"];
    expect(directive(csp, "default-src")).toBe("default-src 'none'");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
  });

  test("key pages load without CSP violations", async ({ page, players }) => {
    const violations = await watchViolations(page);
    const paths = ["/", `/players/insights?player=${players[0].id}`, "/match"];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
    }
    expect(violations).toEqual([]);
  });

  test.describe("the voice recorder", () => {
    test("records without CSP violations", async ({ page, loggedIn }) => {
      const violations = await watchViolations(page);
      await loggedIn();
      await page.goto("/match/voice");
      await expect(page.getByRole("heading", { level: 1, name: "Record by Voice" })).toBeVisible();
      // Recording loads the audio worklet from a blob: URL, the one script the app makes itself.
      await page.getByRole("button", { name: "Record" }).click();
      await expect(page.getByRole("button", { name: "Listening Tap to stop" })).toBeVisible();
      expect(violations).toEqual([]);
    });
  });
});
