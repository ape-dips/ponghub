import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { listMatches, type ApiPlayer } from "./support/api";

// Every test records matches between this worker's own players (fixtures.ts),
// so it can check exactly what was stored without racing other tests.

type StoredMatch = { id: number; playerIds: [number, number]; winnerId: number; scores: [number, number] };

const matchForm = (page: Page) => page.locator('[data-name="match-form"]');

/** Picks both players by typing their full names: P1 auto-advances to P2. */
const pickPlayersByKeyboard = async (page: Page, one: ApiPlayer, two: ApiPlayer) => {
  await matchForm(page).getByRole("combobox").first().click();
  await page.keyboard.type(one.name);
  await page.keyboard.press("Enter");
  await page.keyboard.type(two.name);
  await page.keyboard.press("Enter");
};

const lastMatchBetween = async (page: Page, one: ApiPlayer, two: ApiPlayer) => {
  const matches = (await listMatches(page.request)) as StoredMatch[];
  return matches
    .filter((m) => m.playerIds.includes(one.id) && m.playerIds.includes(two.id))
    .sort((a, b) => b.id - a.id)[0];
};

const matchPosted = (page: Page) =>
  page.waitForResponse((r) => r.url().includes("/backend/matches") && r.request().method() === "POST");

test.describe("match recording", () => {
  test("a match recorded through the API is stored with its result", async ({ page, players, record }) => {
    const [winner, loser] = players;
    const match = await record(winner, loser, [11, 7]);

    expect(await lastMatchBetween(page, winner, loser)).toMatchObject({
      id: match.id,
      winnerId: winner.id,
      scores: [11, 7],
    });
  });

  test("recording through the match page stores the picked players and score", async ({
    page,
    players,
    loggedIn,
  }) => {
    const [one, two] = players;
    await loggedIn();
    await page.goto("/match", { waitUntil: "networkidle" });
    await pickPlayersByKeyboard(page, one, two);
    await expect(matchForm(page).getByRole("combobox").first()).toHaveValue(one.name);
    await expect(matchForm(page).getByRole("combobox").nth(1)).toHaveValue(two.name);

    await page.locator('input[aria-label="Player One score"]').fill("12");
    await page.locator('input[aria-label="Player Two score"]').fill("10");
    const posted = matchPosted(page);
    await page.getByRole("button", { name: "Record result" }).click();
    const response = await posted;
    expect(response.ok()).toBe(true);
    const { id } = (await response.json()) as { id: number };

    expect(await lastMatchBetween(page, one, two)).toMatchObject({ id, winnerId: one.id, scores: [12, 10] });
  });

  test("keyboard player selection does not trigger a spurious submit", async ({ page, players }) => {
    const [one, two] = players;
    await page.goto("/match", { waitUntil: "networkidle" });
    const form = matchForm(page);
    const errorText = page.getByText("Pick two different players to record the match.");

    await form.getByRole("combobox").first().click();
    await page.keyboard.type(one.name);
    await expect(form.locator("[role='option']").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(errorText).not.toBeVisible();
    await expect(form.getByRole("combobox").first()).toHaveValue(one.name);

    // Selecting P1 auto-advances focus to P2 (no Tab needed)
    await expect(form.getByRole("combobox").nth(1)).toBeFocused();
    await page.keyboard.type(two.name);
    await expect(form.locator("[role='option']").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(errorText).not.toBeVisible();
    await expect(form.getByRole("combobox").nth(1)).toHaveValue(two.name);

    await expect(form.locator('[data-name="preview-details"]')).toBeVisible();
  });

  test("score hotkeys: ArrowLeft widens the gap, ArrowRight closes it, Space swaps the winner", async ({
    page,
    players,
  }) => {
    await page.goto("/match", { waitUntil: "networkidle" });
    const p1Score = page.locator('input[aria-label="Player One score"]');
    const p2Score = page.locator('input[aria-label="Player Two score"]');
    await pickPlayersByKeyboard(page, players[0], players[1]);
    await expect(matchForm(page).locator('[data-name="preview-details"]')).toBeVisible();

    // Default scores are 11-9 (P1 wins)
    await expect(p1Score).toHaveValue("11");
    await expect(p2Score).toHaveValue("9");

    await page.keyboard.press("ArrowLeft");
    await expect(p1Score).toHaveValue("11");
    await expect(p2Score).toHaveValue("8");

    await page.keyboard.press(" ");
    await expect(p1Score).toHaveValue("8");
    await expect(p2Score).toHaveValue("11");

    await page.keyboard.press("ArrowRight");
    await expect(p1Score).toHaveValue("9");
    await expect(p2Score).toHaveValue("11");

    // The loser's score stops at 0, never negative
    for (let i = 0; i < 11; i++) await page.keyboard.press("ArrowLeft");
    await expect(p1Score).toHaveValue("0");
    await expect(p2Score).toHaveValue("11");
  });

  test("tab order skips score inputs: P1 → P2 → Backdate → H2H → Submit", async ({ page, players }) => {
    await page.goto("/match", { waitUntil: "networkidle" });
    const form = matchForm(page);
    const submitButton = page.getByRole("button", { name: "Record result" });
    const h2hLink = page.getByRole("link", { name: /View full H2H/ });

    // Submit stays disabled (unfocusable) until both players are picked
    await pickPlayersByKeyboard(page, players[0], players[1]);
    await expect(submitButton).toBeEnabled();
    await expect(h2hLink).toBeVisible();
    await form.getByRole("combobox").first().focus();

    await page.keyboard.press("Tab");
    await expect(form.getByRole("combobox").nth(1)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Backdate this match?" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(h2hLink).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(submitButton).toBeFocused();
  });

  test("Enter submits the match, shows the result and returns focus to Player 1", async ({
    page,
    players,
    loggedIn,
  }) => {
    const [one, two] = players;
    await loggedIn();
    await page.goto("/match", { waitUntil: "networkidle" });
    await pickPlayersByKeyboard(page, one, two);
    await expect(matchForm(page).locator('[data-name="preview-details"]')).toBeVisible();

    const posted = matchPosted(page);
    await page.keyboard.press("Enter");
    expect((await posted).ok()).toBe(true);

    await expect(page.getByText(/Final score/)).toBeVisible();
    await expect(matchForm(page).getByRole("combobox").first()).toBeFocused();
    expect(await lastMatchBetween(page, one, two)).toMatchObject({ winnerId: one.id, scores: [11, 9] });
  });
});
