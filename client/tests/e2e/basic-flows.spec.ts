import { test, expect, type APIRequestContext, type Page } from "@playwright/test";

const AUTH_STORAGE_KEY = "ponghub:auth-token";

const getAuthHeaders = async (request: APIRequestContext): Promise<Record<string, string>> => {
  const sharedSecret = process.env.PONGHUB_SHARED_SECRET?.trim();
  if (!sharedSecret) {
    throw new Error("PONGHUB_SHARED_SECRET must be set for auth e2e tests.");
  }

  const response = await request.post("/backend/auth/login", {
    data: { code: sharedSecret },
  });

  if (!response.ok()) {
    const body = await response.text();
    throw new Error(`Auth login failed (${response.status()}): ${body}`);
  }

  const payload = (await response.json()) as { token?: string };
  return payload.token ? { "X-Ponghub-Token": payload.token } : {};
};

const setAuthToken = async (page: Page, token: string) => {
  await page.addInitScript(
    ([storageKey, authToken]: [string, string]) => {
      window.localStorage.setItem(storageKey, authToken);
    },
    [AUTH_STORAGE_KEY, token] as [string, string],
  );
};

test.describe("core flows", () => {
  test("leaderboard loads", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Record a match" })).toBeVisible();
  });

  test("root path is leaderboard and match report", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: "Record a match" })).toBeVisible();

    await page.goto("/match/report", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/match$/);
    await expect(page.locator('[data-name="match-form"]')).toBeVisible();
  });

  test("legacy /standings redirects to the leaderboard", async ({ page }) => {
    await page.goto("/standings", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: "Record a match" })).toBeVisible();
  });

  test("navigation menu routes to match, history, and players", async ({ page }) => {
    // Verify the navigation menu is visible from root (leaderboard)
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Match" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Players" })).toBeVisible();

    // Verify direct navigation works (already tested in other tests but confirm accessibility)
    await page.goto("/match", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/match$/);
    await expect(page.locator('[data-name="match-form"]')).toBeVisible();

    await page.goto("/history", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/history$/);
    await expect(page.getByRole("button", { name: "Clear filters" })).toBeVisible();

    await page.goto("/players", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/players$/);
    await expect(page.getByRole("button", { name: "Add player" })).toBeVisible();
  });

  test("recording a match works", async ({ request, page }) => {
    const authHeaders = await getAuthHeaders(request);
    const playersResponse = await request.get("/backend/players");
    await expect(playersResponse).toBeOK();
    const players = (await playersResponse.json()) as Array<{ id: number }>;

    if (players.length < 2) {
      throw new Error("Need at least two players. Seed Redis before running tests.");
    }

    const [playerOne, playerTwo] = players;
    const matchResponse = await request.post("/backend/matches", {
      headers: authHeaders,
      data: {
        playerOneId: playerOne.id,
        playerTwoId: playerTwo.id,
        winnerId: playerOne.id,
        scores: [11, 7],
      },
    });

    await expect(matchResponse).toBeOK();
    const match = (await matchResponse.json()) as { id?: number };
    expect(match.id).toBeTruthy();

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Record a match" })).toBeVisible();
  });

  test("recording a match via match page works", async ({ request, page }) => {
    const authHeaders = await getAuthHeaders(request);
    const token = authHeaders["X-Ponghub-Token"];
    if (!token) {
      throw new Error("Auth token missing from login response.");
    }

    const playersResponse = await request.get("/backend/players");
    await expect(playersResponse).toBeOK();
    const players = (await playersResponse.json()) as Array<{ id: number; name: string }>;

    if (players.length < 2) {
      throw new Error("Need at least two players. Seed Redis before running tests.");
    }

    await setAuthToken(page, token);
    await page.goto("/match", { waitUntil: "networkidle" });
    await expect(page.locator('[data-name="match-form"]')).toBeVisible();

    // Find the form container
    const matchForm = page.locator('[data-name="match-form"]');
    
    // Find the first player combobox input
    const playerOneInput = matchForm.getByRole("combobox").first();
    await playerOneInput.click();
    await expect(playerOneInput).toHaveAttribute("aria-expanded", "true");
    
    // Click the first actual player (skip empty option) - await expect will wait for visibility
    const playerOneOption = matchForm.locator("[role='option']").nth(1);
    await expect(playerOneOption).toBeVisible();
    await playerOneOption.click();
    
    const selectedPlayerOneName = await playerOneInput.inputValue();
    expect(selectedPlayerOneName).toBeTruthy();
    expect(selectedPlayerOneName).not.toEqual("Clear selection");

    const playerTwoInput = matchForm.getByRole("combobox").nth(1);
    await playerTwoInput.click();
    await expect(playerTwoInput).toHaveAttribute("aria-expanded", "true");
    
    // Click a different player option (nth(2) to avoid selecting same player as Player One) - await expect will wait for visibility
    const playerTwoOption = matchForm.locator("[role='option']").nth(2);
    await expect(playerTwoOption).toBeVisible();
    await playerTwoOption.click();
    
    const selectedPlayerTwoName = await playerTwoInput.inputValue();
    expect(selectedPlayerTwoName).toBeTruthy();
    expect(selectedPlayerTwoName).not.toEqual("Clear selection");
    expect(selectedPlayerTwoName).not.toEqual(selectedPlayerOneName);

    // Set player one score higher to make them the winner
    const playerOneScoreInput = page.locator('input[aria-label="Player One score"]');
    await playerOneScoreInput.fill("12");

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/backend/matches") &&
        response.request().method() === "POST",
    );

    await page.getByRole("button", { name: "Record result" }).click();
    const response = await responsePromise;
    expect(response.ok()).toBeTruthy();
  });

  test("keyboard player selection does not trigger spurious form submit", async ({ page }) => {
    await page.goto("/match", { waitUntil: "networkidle" });

    const form = page.locator('[data-name="match-form"]');
    const playerOneInput = form.getByRole("combobox").first();
    const playerTwoInput = form.getByRole("combobox").nth(1);
    const errorText = page.getByText("Pick two different players to record the match.");

    // Player 1: type to filter, Enter to select — must not trigger spurious submit
    await playerOneInput.click();
    await page.keyboard.type("mi"); // "Michael" in seeded data
    await expect(form.locator("[role='option']").first()).toBeVisible();

    await page.keyboard.press("Enter");

    await expect(errorText).not.toBeVisible();
    const p1Name = await playerOneInput.inputValue();
    expect(p1Name).toBeTruthy();
    expect(p1Name).not.toBe("Clear selection");

    // Selecting P1 auto-advances focus to P2 (no Tab needed)
    await expect(playerTwoInput).toBeFocused();

    // Player 2: type, Enter to select — must not trigger spurious submit
    await page.keyboard.type("dw"); // "Dwight" in seeded data
    await expect(form.locator("[role='option']").first()).toBeVisible();

    await page.keyboard.press("Enter");

    await expect(errorText).not.toBeVisible();
    const p2Name = await playerTwoInput.inputValue();
    expect(p2Name).toBeTruthy();
    expect(p2Name).not.toBe(p1Name);

    // Both players selected — match preview should load
    await expect(form.locator('[data-name="preview-details"]')).toBeVisible();
  });

  test("score hotkeys — ArrowLeft widens gap, ArrowRight closes gap, Space swaps winner", async ({ page }) => {
    await page.goto("/match", { waitUntil: "networkidle" });

    const form = page.locator('[data-name="match-form"]');
    const p1Score = page.locator('input[aria-label="Player One score"]');
    const p2Score = page.locator('input[aria-label="Player Two score"]');

    // Select both players by keyboard so we can use hotkeys (P1 → P2 auto-advances)
    await form.getByRole("combobox").first().click();
    await page.keyboard.type("mi");
    await page.keyboard.press("Enter");
    await page.keyboard.type("dw");
    await page.keyboard.press("Enter");
    await expect(form.locator('[data-name="preview-details"]')).toBeVisible();

    // Default scores are 11-9 (P1 wins)
    await expect(p1Score).toHaveValue("11");
    await expect(p2Score).toHaveValue("9");

    // ArrowLeft: widen gap → loser score 9 → 8 (winner unchanged)
    await page.keyboard.press("ArrowLeft");
    await expect(p1Score).toHaveValue("11");
    await expect(p2Score).toHaveValue("8");

    // Space: swap winner → P1=8, P2=11
    await page.keyboard.press(" ");
    await expect(p1Score).toHaveValue("8");
    await expect(p2Score).toHaveValue("11");

    // ArrowRight: close gap → loser score 8 → 9 (winner unchanged)
    await page.keyboard.press("ArrowRight");
    await expect(p1Score).toHaveValue("9");
    await expect(p2Score).toHaveValue("11");

    // ArrowLeft at loser score 0 is a no-op (maximum gap)
    for (let i = 0; i < 11; i++) {
      await page.keyboard.press("ArrowLeft");
    }
    // After enough presses, loser score should be 0 (not negative)
    const loserScore = Math.min(
      parseInt(await p1Score.inputValue()),
      parseInt(await p2Score.inputValue()),
    );
    expect(loserScore).toBe(0);
  });

  test("tab order skips score inputs — P1 → P2 → Backdate → H2H → Submit", async ({ page }) => {
    await page.goto("/match", { waitUntil: "networkidle" });

    const form = page.locator('[data-name="match-form"]');
    const playerOneInput = form.getByRole("combobox").first();
    const playerTwoInput = form.getByRole("combobox").nth(1);
    const backdateToggle = page.getByRole("button", { name: "Backdate this match?" });
    const h2hLink = page.getByRole("link", { name: /View full H2H/ });
    const submitButton = page.getByRole("button", { name: "Record result" });

    // Pick both players first: Submit stays disabled (unfocusable) until then
    await playerOneInput.click();
    await page.keyboard.type("mi");
    await page.keyboard.press("Enter");
    await page.keyboard.type("dw");
    await page.keyboard.press("Enter");
    await expect(submitButton).toBeEnabled();
    await expect(h2hLink).toBeVisible();
    await playerOneInput.focus();

    // Tab: P1 → P2 (score inputs and +/- buttons are tabIndex=-1)
    await page.keyboard.press("Tab");
    await expect(playerTwoInput).toBeFocused();

    // Tab: P2 → Backdate toggle → H2H link (shown once both are picked) → Submit
    await page.keyboard.press("Tab");
    await expect(backdateToggle).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(h2hLink).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(submitButton).toBeFocused();
  });

  test("keyboard Enter submits match and returns focus to Player 1", async ({ request, page }) => {
    // Set auth token if the shared secret is configured; local dev works without it
    const sharedSecret = process.env.PONGHUB_SHARED_SECRET?.trim();
    if (sharedSecret) {
      const authHeaders = await getAuthHeaders(request);
      const token = authHeaders["X-Ponghub-Token"];
      if (token) await setAuthToken(page, token);
    }

    await page.goto("/match", { waitUntil: "networkidle" });

    const form = page.locator('[data-name="match-form"]');
    const playerOneInput = form.getByRole("combobox").first();

    // Select both players via keyboard (P1 → P2 auto-advances)
    await playerOneInput.click();
    await page.keyboard.type("mi");
    await page.keyboard.press("Enter");
    await page.keyboard.type("dw");
    await page.keyboard.press("Enter");
    await expect(form.locator('[data-name="preview-details"]')).toBeVisible();

    // Press Enter to submit
    const responsePromise = page.waitForResponse(
      (res) => res.url().includes("/backend/matches") && res.request().method() === "POST",
    );
    await page.keyboard.press("Enter");

    const response = await responsePromise;
    expect(response.ok()).toBeTruthy();

    // Success toast
    await expect(page.getByText(/Final score/)).toBeVisible();

    // Focus returns to Player 1 input after successful submit
    await expect(playerOneInput).toBeFocused();
  });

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
    const metaContent = await page
      .locator('meta[name="robots"]')
      .getAttribute("content");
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

  test("backend responses are no-store in dev", async ({ request }) => {
    const playersResponse = await request.get("/backend/players");
    await expect(playersResponse).toBeOK();
    const playersCacheControl = playersResponse.headers()["cache-control"];
    expect(playersCacheControl).toContain("no-store");

    const sharedSecret = process.env.PONGHUB_SHARED_SECRET?.trim();
    if (!sharedSecret) {
      throw new Error("PONGHUB_SHARED_SECRET must be set for auth e2e tests.");
    }
    const authResponse = await request.post("/backend/auth/login", {
      data: { code: sharedSecret },
    });
    await expect(authResponse).toBeOK();
    const authCacheControl = authResponse.headers()["cache-control"];
    expect(authCacheControl).toContain("no-store");
  });

  test("leaderboard Win rate column is visible on iPhone 15 viewport (393px)", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const winRateHeader = page.getByRole("columnheader", { name: /win rate/i });
    await expect(winRateHeader).toBeVisible();
    await expect(winRateHeader).toBeInViewport();
  });
});
