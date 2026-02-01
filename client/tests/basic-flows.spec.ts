import { test, expect } from "@playwright/test";

test.describe("core flows", () => {
  test("leaderboard loads", async ({ page }) => {
    await page.goto("/leaderboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Leaderboard", { exact: true })).toBeVisible();
  });

  test("recording a match works", async ({ request, page }) => {
    const playersResponse = await request.get("/backend/players");
    await expect(playersResponse).toBeOK();
    const players = (await playersResponse.json()) as Array<{ id: number }>;

    if (players.length < 2) {
      throw new Error("Need at least two players. Seed Redis before running tests.");
    }

    const [playerOne, playerTwo] = players;
    const matchResponse = await request.post("/backend/matches", {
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
