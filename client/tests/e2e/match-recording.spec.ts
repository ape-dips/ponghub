import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { listMatches, listPlayers, type ApiPlayer } from "./support/api";
import { activeMmr, displayedRating, listStoredMatches } from "./support/matches";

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

    await page.locator('input[aria-label="Player one score"]').fill("12");
    await page.locator('input[aria-label="Player two score"]').fill("10");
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
    const p1Score = page.locator('input[aria-label="Player one score"]');
    const p2Score = page.locator('input[aria-label="Player two score"]');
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

  test("tapping a score selects it, so typing replaces the prefilled number", async ({ page, players }) => {
    await page.goto("/match", { waitUntil: "networkidle" });
    const p1Score = page.locator('input[aria-label="Player one score"]');
    const p2Score = page.locator('input[aria-label="Player two score"]');
    await pickPlayersByKeyboard(page, players[0], players[1]);
    await expect(p2Score).toHaveValue("9");

    // A keyboard: tap the 9 and type 7. It used to read 97.
    await p2Score.click();
    await page.keyboard.type("7");
    await expect(p2Score).toHaveValue("7");
    // A second digit adds to the first, as in any text box.
    await page.keyboard.type("5");
    await expect(p2Score).toHaveValue("75");
    // A phone keyboard sends text, not key presses.
    await p1Score.click();
    await page.keyboard.insertText("3");
    await expect(p1Score).toHaveValue("3");
  });

  test("Tab and Shift+Tab move between the scores and on out of them", async ({ page, players }) => {
    await page.goto("/match", { waitUntil: "networkidle" });
    const form = matchForm(page);
    const p1Score = page.locator('input[aria-label="Player one score"]');
    const p2Score = page.locator('input[aria-label="Player two score"]');
    await pickPlayersByKeyboard(page, players[0], players[1]);
    await expect(page.getByRole("link", { name: "Full head-to-head" })).toBeVisible();

    await p1Score.click();
    await page.keyboard.press("Tab");
    await expect(p2Score).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(p1Score).toBeFocused();
    // Past either end, focus leaves the scores: back to Player two, the field before them
    // in reading order (#297). Tab used to flip between them for good.
    await page.keyboard.press("Shift+Tab");
    await expect(form.getByRole("combobox").nth(1)).toBeFocused();
    await p2Score.click();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Full head-to-head" })).toBeFocused();
  });

  test("tab order is reading order: P1 → P2 → both scores → head-to-head → Backdate → Submit", async ({ page, players }) => {
    await page.goto("/match", { waitUntil: "networkidle" });
    const form = matchForm(page);
    const submitButton = page.getByRole("button", { name: "Record result" });
    const h2hLink = page.getByRole("link", { name: "Full head-to-head" });

    // Submit stays disabled (unfocusable) until both players are picked
    await pickPlayersByKeyboard(page, players[0], players[1]);
    await expect(submitButton).toBeEnabled();
    await expect(h2hLink).toBeVisible();
    await form.getByRole("combobox").first().focus();

    await page.keyboard.press("Tab");
    await expect(form.getByRole("combobox").nth(1)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator('input[aria-label="Player one score"]')).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator('input[aria-label="Player two score"]')).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(h2hLink).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Backdate this match?" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(submitButton).toBeFocused();
    // With a mouse the shortcuts are listed under the button.
    await expect(form.getByText("swap winner")).toBeVisible();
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

    await expect(page.getByRole("status", { name: "Match recorded" })).toContainText(`${one.name} 11-9 ${two.name}`);
    await expect(matchForm(page).getByRole("combobox").first()).toBeFocused();
    expect(await lastMatchBetween(page, one, two)).toMatchObject({ winnerId: one.id, scores: [11, 9] });
  });

  test("after recording, a confirmation shows the score and each player's new ELO and rating change", async ({
    page,
    request,
    players,
    loggedIn,
  }) => {
    const [one, two] = players;
    await loggedIn();
    await page.goto("/match", { waitUntil: "networkidle" });
    await pickPlayersByKeyboard(page, one, two);
    await expect(matchForm(page).locator('[data-name="preview-details"]')).toBeVisible();

    const posted = matchPosted(page);
    await page.getByRole("button", { name: "Record result" }).click();
    const { id } = (await (await posted).json()) as { id: number };

    const all = await listStoredMatches(request);
    const before = all.filter((m) => m.id !== id);
    const roster = await listPlayers(request);
    const mmr = await activeMmr(request);
    const confirmation = page.getByRole("status", { name: "Match recorded" });
    await expect(confirmation).toContainText(`${one.name} 11-9 ${two.name}`);
    for (const player of [one, two]) {
      const after = displayedRating(roster, all, mmr, player.id);
      const delta = after - displayedRating(roster, before, mmr, player.id);
      const sign = delta > 0 ? "+" : "−";
      await expect(confirmation.getByRole("listitem").filter({ hasText: player.name })).toHaveText(
        `${player.name}${after}${delta === 0 ? "" : `${sign}${Math.abs(delta)}`}`,
      );
    }
  });

  test("player two's list starts with player one's recent opponents", async ({ page, players, record }) => {
    const [one, two, three] = players;
    await record(one, three, [11, 5]);
    await record(two, one, [11, 7]);
    await page.goto("/match", { waitUntil: "networkidle" });
    const form = matchForm(page);
    await form.getByRole("combobox").first().click();
    await page.keyboard.type(one.name);
    await page.keyboard.press("Enter");

    await form.getByRole("combobox").nth(1).click();
    const options = form.getByRole("option");
    // The first option clears the pick; then the most recent opponent, then the one before.
    await expect(options.nth(1)).toHaveText(`${two.name}Recent`);
    await expect(options.nth(2)).toHaveText(`${three.name}Recent`);
  });
});

test.describe("match recording on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a picked name stops before the clear button, which is a 44px target (#232)", async ({ page, players }) => {
    await page.goto("/match", { waitUntil: "networkidle" });
    await pickPlayersByKeyboard(page, players[0], players[1]);
    const form = matchForm(page);
    const picker = form.getByRole("combobox").first();
    const clear = (await form.getByRole("button", { name: "Clear selection" }).first().boundingBox())!;
    expect(clear.width).toBeGreaterThanOrEqual(44);
    expect(clear.height).toBeGreaterThanOrEqual(44);
    const text = await picker.evaluate((el) => {
      const style = getComputedStyle(el);
      const right = el.getBoundingClientRect().right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
      return { right, overflow: style.textOverflow };
    });
    expect(text.right).toBeLessThanOrEqual(clear.x);
    expect(text.overflow).toBe("ellipsis");
  });

  test("big controls, one full-width Record result button and no keyboard hints", async ({ page, players }) => {
    await page.goto("/match", { waitUntil: "networkidle" });
    const form = matchForm(page);
    await pickPlayersByKeyboard(page, players[0], players[1]);

    const picker = form.getByRole("combobox").first();
    const pickerBox = (await picker.boundingBox())!;
    expect(pickerBox.height).toBeGreaterThanOrEqual(48);
    expect(await picker.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
    expect(await picker.evaluate((el) => getComputedStyle(el).textAlign)).toMatch(/left|start/);

    for (const name of ["Raise player one score", "Lower player one score", "Raise player two score", "Lower player two score"]) {
      const box = (await form.getByRole("button", { name }).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await form.getByRole("button", { name: "Raise player two score" }).tap();
    await expect(page.locator('input[aria-label="Player two score"]')).toHaveValue("10");

    const submit = (await form.getByRole("button", { name: "Record result" }).boundingBox())!;
    const formBox = (await form.boundingBox())!;
    expect(submit.width).toBeGreaterThanOrEqual(formBox.width - 1);
    expect(submit.height).toBeGreaterThanOrEqual(48);
    await expect(form.getByText("swap winner")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
