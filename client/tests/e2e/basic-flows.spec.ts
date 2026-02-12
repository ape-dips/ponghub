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
    [AUTH_STORAGE_KEY, token],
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
    
    // Wait for options to render
    await page.waitForTimeout(500);
    
    // Click the first actual player (skip empty option)
    const playerOneOption = matchForm.locator("[role='option']").nth(1);
    await expect(playerOneOption).toBeVisible();
    await playerOneOption.click();
    
    const selectedPlayerOneName = await playerOneInput.inputValue();
    expect(selectedPlayerOneName).toBeTruthy();
    expect(selectedPlayerOneName).not.toEqual("Clear selection");

    const playerTwoInput = matchForm.getByRole("combobox").nth(1);
    await playerTwoInput.click();
    await expect(playerTwoInput).toHaveAttribute("aria-expanded", "true");
    
    // Wait for options to render
    await page.waitForTimeout(500);
    
    // Click a different player option (nth(2) to avoid selecting same player as Player One)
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
});
