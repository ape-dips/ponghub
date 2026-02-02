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
    await page.goto("/leaderboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Match performance snapshot" })).toBeVisible();
  });

  test("redirects from root and match report", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/leaderboard$/);
    await expect(page.getByRole("heading", { name: "Match performance snapshot" })).toBeVisible();

    await page.goto("/match/report", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/match$/);
    await expect(page.locator('[data-name="match-form"]')).toBeVisible();
  });

  test("navigation menu routes to match, history, and players", async ({ page }) => {
    await page.goto("/leaderboard", { waitUntil: "domcontentloaded" });

    await page.getByRole("button", { name: "Match" }).click();
    const newLink = page.getByRole("link", { name: "New" });
    await newLink.waitFor({ state: "attached" });
    await expect(newLink).toHaveAttribute("href", "/match");
    await page.goto("/match", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/match$/);
    await expect(page.locator('[data-name="match-form"]')).toBeVisible();

    await page.goto("/leaderboard", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Match" }).click();
    const historyLink = page.getByRole("link", { name: "History" });
    await historyLink.waitFor({ state: "attached" });
    await expect(historyLink).toHaveAttribute("href", "/history");
    await page.goto("/history", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Every rally logged so far" })).toBeVisible();

    await page.goto("/leaderboard", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Players" }).click();
    const manageLink = page.getByRole("link", { name: "Manage" });
    await manageLink.waitFor({ state: "attached" });
    await expect(manageLink).toHaveAttribute("href", "/players");
    await page.goto("/players", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Manage the roster" })).toBeVisible();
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

    await page.goto("/leaderboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Match performance snapshot" })).toBeVisible();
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

    const [playerOne, playerTwo] = players;
    await setAuthToken(page, token);
    await page.goto("/match", { waitUntil: "domcontentloaded" });

    const comboboxes = page.getByRole("combobox");
    await comboboxes.nth(0).click();
    await comboboxes.nth(0).fill(playerOne.name);
    await page
      .getByRole("listbox")
      .getByRole("button", { name: playerOne.name })
      .click();

    await comboboxes.nth(1).click();
    await comboboxes.nth(1).fill(playerTwo.name);
    await page
      .getByRole("listbox")
      .getByRole("button", { name: playerTwo.name })
      .click();

    await page
      .locator('[data-name="winner-section"]')
      .getByRole("button", { name: playerOne.name })
      .click();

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
