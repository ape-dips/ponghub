import { test, expect, type APIRequestContext } from "@playwright/test";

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

test.describe("core flows", () => {
  test("leaderboard loads", async ({ page }) => {
    await page.goto("/leaderboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Leaderboard", { exact: true })).toBeVisible();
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
    await expect(page.getByText("Leaderboard", { exact: true })).toBeVisible();
  });
});
