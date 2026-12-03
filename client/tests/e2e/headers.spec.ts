import { test, expect } from "./support/fixtures";

test.describe("robots and cache headers", () => {
  test("robots.txt disallows all crawlers and named ML bots", async ({ request }) => {
    const response = await request.get("/robots.txt");
    await expect(response).toBeOK();
    const body = await response.text();

    // Field names are case-insensitive (RFC 9309); Next.js writes "User-Agent".
    expect(body).toMatch(/^User-agent: \*$/im);
    expect(body).toContain("Disallow: /");

    const mlBots = [
      "GPTBot",
      "ChatGPT-User",
      "CCBot",
      "anthropic-ai",
      "Claude-Web",
      "cohere-ai",
      "Google-Extended",
      "PerplexityBot",
      "Bytespider",
      "Diffbot",
    ];
    for (const bot of mlBots) {
      expect(body).toMatch(new RegExp(`^User-agent: ${bot}$`, "im"));
    }
  });

  test("HTML pages carry noindex meta robots tag", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const metaContent = await page.locator('meta[name="robots"]').getAttribute("content");
    expect(metaContent).not.toBeNull();
    expect(metaContent).toContain("noindex");
    expect(metaContent).toContain("nofollow");
    expect(metaContent).toContain("noarchive");
    expect(metaContent).toContain("nosnippet");
  });

  test("all responses carry X-Robots-Tag header", async ({ request }) => {
    const htmlResponse = await request.get("/");
    expect(htmlResponse.headers()["x-robots-tag"]).toContain("noindex");

    const apiResponse = await request.get("/backend/players");
    expect(apiResponse.headers()["x-robots-tag"]).toContain("noindex");

    const robotsResponse = await request.get("/robots.txt");
    expect(robotsResponse.headers()["x-robots-tag"]).toContain("noindex");
  });

  test("backend responses are no-store", async ({ request }) => {
    const playersResponse = await request.get("/backend/players");
    await expect(playersResponse).toBeOK();
    expect(playersResponse.headers()["cache-control"]).toContain("no-store");

    const authResponse = await request.post("/backend/auth/login", {
      data: { code: process.env.PONGHUB_SHARED_SECRET },
    });
    await expect(authResponse).toBeOK();
    expect(authResponse.headers()["cache-control"]).toContain("no-store");
  });
});
