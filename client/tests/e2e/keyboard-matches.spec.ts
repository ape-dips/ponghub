import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import type { ApiPlayer } from "./support/api";
import { waitForHydration } from "./support/hydration";
import { expectFocusRing, tabExpect, tabTo } from "./support/keyboard";
import { listStoredMatches } from "./support/matches";
import { loadSharedSecret } from "./support/shared-secret";
import { createTournament, deleteTournament, getTournament } from "./support/tournament";

// Recording matches with the keyboard only (#297): no click() anywhere in this
// file. Each flow runs on a desktop and a phone viewport. Matches are between
// this worker's own players, so the stored results can be checked exactly.

const VIEWPORTS = [
  { name: "desktop", viewport: { width: 1280, height: 900 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
] as const;

const form = (page: Page) => page.locator('[data-name="match-form"]');
const picker = (page: Page, index: 0 | 1) => form(page).getByRole("combobox").nth(index);
const score = (page: Page, index: 0 | 1) =>
  page.getByRole("textbox", { name: index === 0 ? "Player one score" : "Player two score", exact: true });

const newestBetween = async (page: Page, one: ApiPlayer, two: ApiPlayer) =>
  (await listStoredMatches(page.request))
    .filter((m) => m.playerIds.includes(one.id) && m.playerIds.includes(two.id))
    .sort((a, b) => b.id - a.id)[0];

const matchPosted = (page: Page) =>
  page.waitForResponse((r) => r.url().endsWith("/backend/matches") && r.request().method() === "POST");

/** Types both players' names, each followed by Enter: Player one hands focus to Player two. */
const pickPlayers = async (page: Page, one: ApiPlayer, two: ApiPlayer) => {
  await expect(picker(page, 0)).toBeFocused();
  await page.keyboard.type(one.name);
  await page.keyboard.press("Enter");
  await expect(picker(page, 0)).toHaveValue(one.name);
  await expect(picker(page, 1)).toBeFocused();
  await page.keyboard.type(two.name);
  await page.keyboard.press("Enter");
  await expect(picker(page, 1)).toHaveValue(two.name);
};

for (const { name, viewport } of VIEWPORTS) {
  test.describe(`keyboard only, ${name}`, () => {
    test.use({ viewport });

    test("signed out: pick, score and record a match through the access-code gate", async ({ page, players }) => {
      const [one, two] = players;
      await page.goto("/match");
      await waitForHydration(page);
      await pickPlayers(page, one, two);

      // The scores are the next stops after the players, in reading order, with a visible ring.
      await tabExpect(page, score(page, 0));
      await expectFocusRing(page);
      await page.keyboard.type("11");
      await tabExpect(page, score(page, 1));
      await expectFocusRing(page);
      await page.keyboard.type("7");
      await expect(score(page, 0)).toHaveValue("11");
      await expect(score(page, 1)).toHaveValue("7");

      // Enter submits; signed out, that opens the access-code gate.
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const code = dialog.getByRole("textbox").first();
      await expect(code).toBeFocused();

      // Keys typed in the dialog belong to it: Space and the arrows don't change the scores,
      // and Enter submits the code, not the match.
      await page.keyboard.press(" ");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Backspace");
      await page.keyboard.type(loadSharedSecret());
      await expect(code).toHaveValue(loadSharedSecret());
      await page.keyboard.press("Enter");
      await expect(dialog).toBeHidden();
      await expect(score(page, 0)).toHaveValue("11");
      await expect(score(page, 1)).toHaveValue("7");

      // Signed in now: Enter records the match. (Where focus goes when the
      // access-code dialog closes is the dialog's job, #298.)
      const posted = matchPosted(page);
      await page.keyboard.press("Enter");
      const { id } = (await (await posted).json()) as { id: number };
      expect(await newestBetween(page, one, two)).toMatchObject({ id, winnerId: one.id, scores: [11, 7] });
      await expect(page.getByRole("status", { name: "Match recorded" })).toContainText(`${one.name} 11-7 ${two.name}`);
      // Ready for the next match.
      await expect(picker(page, 0)).toBeFocused();
    });

    test("signed in: Tab and Shift+Tab follow the form in reading order", async ({ page, players, loggedIn }) => {
      const [one, two] = players;
      await loggedIn();
      await page.goto("/match");
      await waitForHydration(page);

      await tabExpect(page, page.getByRole("link", { name: "Record by voice" }), "Shift+Tab");
      await tabExpect(page, picker(page, 0));
      await pickPlayers(page, one, two);
      await tabExpect(page, score(page, 0));
      await tabExpect(page, score(page, 1));
      await tabTo(page, page.getByRole("button", { name: "Backdate this match?" }));
      await tabExpect(page, page.getByRole("button", { name: "Record result" }));
      await tabTo(page, score(page, 1), { back: true });
      await tabExpect(page, score(page, 0), "Shift+Tab");
      await tabExpect(page, picker(page, 1), "Shift+Tab");
    });

    test("signed in: a second match records straight after the first", async ({ page, players, loggedIn }) => {
      const [one, two, three] = players;
      await loggedIn();
      await page.goto("/match");
      await waitForHydration(page);
      await pickPlayers(page, one, two);

      await tabExpect(page, score(page, 0));
      await page.keyboard.type("9");
      await tabExpect(page, score(page, 1));
      await page.keyboard.type("11");
      let posted = matchPosted(page);
      await page.keyboard.press("Enter");
      let { id } = (await (await posted).json()) as { id: number };
      expect(await newestBetween(page, one, two)).toMatchObject({ id, winnerId: two.id, scores: [9, 11] });
      await expect(picker(page, 0)).toBeFocused();

      // The next match: a new Player one, the same opponent, new scores.
      await page.keyboard.type(three.name);
      await page.keyboard.press("Enter");
      await expect(picker(page, 0)).toHaveValue(three.name);
      await expect(picker(page, 1)).toBeFocused();
      await tabExpect(page, score(page, 0));
      await page.keyboard.type("11");
      await tabExpect(page, score(page, 1));
      await page.keyboard.type("4");
      posted = matchPosted(page);
      await page.keyboard.press("Enter");
      ({ id } = (await (await posted).json()) as { id: number });
      expect(await newestBetween(page, three, two)).toMatchObject({ id, winnerId: three.id, scores: [11, 4] });
      await expect(picker(page, 0)).toBeFocused();
    });

    test("a tournament match: open, record, close, and focus comes back to its card", async ({
      page,
      players,
      request,
      token,
      loggedIn,
    }) => {
      const [a, b, c, d] = players;
      const tournament = await createTournament(request, token, `Keyboard ${name} ${Date.now()}`, [a, b, c, d]);
      try {
        await loggedIn();
        await page.goto(`/tournament/${tournament.id}`);
        await waitForHydration(page);
        const semi = tournament.matches.find((m) => !m.isBye && m.playerOneId && m.playerTwoId && m.winnerId === undefined)!;
        const names = new Map(players.map((p) => [p.id, p]));
        const [p1, p2] = [names.get(semi.playerOneId!)!, names.get(semi.playerTwoId!)!];
        const opener = page.locator(`button[data-match-id="${semi.id}"]:visible`).first();
        const focusedCard = page.locator(`:focus[data-match-id="${semi.id}"]`);

        // Escape closes the dialog and focus goes back to the card that opened it.
        await tabTo(page, opener);
        await expectFocusRing(page);
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByLabel(`${p1.name}, points`)).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(focusedCard).toHaveCount(1);

        // The series length is one stop: arrows move the choice, Tab moves on.
        await page.keyboard.press("Enter");
        await expect(dialog.getByLabel(`${p1.name}, points`)).toBeFocused();
        await tabExpect(page, dialog.getByRole("radio", { name: "Best of 1" }), "Shift+Tab");
        await page.keyboard.press("ArrowRight");
        await expect(dialog.getByRole("radio", { name: "Best of 3" })).toBeFocused();
        await expect(dialog.getByRole("radio", { name: "Best of 3" })).toBeChecked();
        await page.keyboard.press("ArrowLeft");
        await expect(dialog.getByRole("radio", { name: "Best of 1" })).toBeChecked();
        await tabExpect(page, dialog.getByLabel(`${p1.name}, points`));

        // Type the points, Enter saves, Enter again on Done closes it.
        await page.keyboard.type("11");
        await tabExpect(page, dialog.getByLabel(`${p2.name}, points`));
        await page.keyboard.type("6");
        await page.keyboard.press("Enter");
        const done = dialog.getByRole("button", { name: "Done" });
        await expect(done).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(dialog).toBeHidden();
        await expect(focusedCard).toHaveCount(1);

        const saved = (await getTournament(request, tournament.id))!.matches.find((m) => m.id === semi.id)!;
        expect(saved).toMatchObject({ winnerId: p1.id, scores: [[11, 6]] });
      } finally {
        await deleteTournament(request, token, tournament.id);
      }
    });
  });
}
