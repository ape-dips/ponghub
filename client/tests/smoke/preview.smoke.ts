import { expect, test, type Page } from "@playwright/test";

/**
 * Read-only smoke test for a deployed preview. It only issues GET requests and
 * never clicks, types or submits, so it can't write to the preview's Redis.
 */

// Every page route that renders (legacy redirects are checked below).
const ROUTES: { path: string; heading: RegExp; level?: number }[] = [
  { path: "/", heading: /Leaderboard/ },
  { path: "/players", heading: /^Players$/ },
  { path: "/players/insights", heading: /Player Insights/ },
  { path: "/players/compare", heading: /Compare Players/ },
  { path: "/matchup", heading: /Head-to-Head/ },
  { path: "/match", heading: /Record Match/ },
  { path: "/match/voice", heading: /Record by Voice/ },
  { path: "/history", heading: /Match History/ },
  { path: "/stats", heading: /Hall of Fame/ },
  { path: "/whats-new", heading: /What's New/ },
  { path: "/privacy", heading: /Privacy/ },
  { path: "/tournament", heading: /Tournaments/ },
];

// Read-only API endpoints the pages depend on.
const API_GETS = ["/backend/players", "/backend/seasons", "/backend/stats", "/backend/auth/status"];

const watch = (page: Page) => {
  const consoleErrors: string[] = [];
  const backendFailures: string[] = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(`uncaught: ${e.message}`));
  page.on("requestfailed", (r) => {
    if (r.url().includes("/backend")) backendFailures.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`);
  });
  page.on("response", (r) => {
    if (r.url().includes("/backend") && r.status() >= 400) backendFailures.push(`${r.status()} ${r.url()}`);
  });
  return { consoleErrors, backendFailures };
};

test.beforeAll(async ({ request }) => {
  // No redirect-following: Deployment Protection answers 302 to vercel.com/sso-api.
  const res = await request.get("/robots.txt", { maxRedirects: 0 });
  if ([301, 302, 303, 307, 308, 401, 403].includes(res.status())) {
    const hasSecret = Boolean(process.env.VERCEL_AUTOMATION_BYPASS_SECRET);
    throw new Error(
      `Preview answered ${res.status()} (${res.headers()["location"] ?? "no redirect"}) for /robots.txt: Deployment Protection is blocking the smoke test. ` +
        (hasSecret
          ? "VERCEL_AUTOMATION_BYPASS_SECRET is set but was rejected: check it matches the project's Protection Bypass for Automation secret."
          : "Add the repo secret VERCEL_AUTOMATION_BYPASS_SECRET (see docs/testing.md, \"Preview smoke test\")."),
    );
  }
});

for (const { path, heading, level = 1 } of ROUTES) {
  test(`${path} renders cleanly`, async ({ page }) => {
    const { consoleErrors, backendFailures } = watch(page);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["x-robots-tag"]).toContain("noindex");
    await expect(page.getByRole("heading", { level }).first()).toHaveText(heading);
    await page.waitForLoadState("networkidle");
    expect(backendFailures).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}

for (const path of API_GETS) {
  test(`GET ${path} is healthy and uncached`, async ({ request }) => {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("no-store");
  });
}

test("robots.txt disallows all crawlers", async ({ request }) => {
  const res = await request.get("/robots.txt");
  expect(res.status()).toBe(200);
  expect(await res.text()).toMatch(/User-Agent: \*\s+Disallow: \//i);
});

for (const [from, to] of [["/players/stats", "/players/insights"], ["/standings", "/"], ["/match/report", "/match"]]) {
  test(`${from} redirects to ${to}`, async ({ request }) => {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers()["location"], "http://x").pathname).toBe(to);
  });
}
