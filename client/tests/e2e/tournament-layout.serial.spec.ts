import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { authHeaders } from "./support/api";
import { createTournament, deleteTournament } from "./support/tournament";

// Layout bugs the owner reported on the tournament pages (#222). Serial for
// the same reason as tournament.serial.spec.ts (#193).

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Every pair of boxes that overlap, by label. */
const overlapping = async (items: Locator) => {
  const boxes = await Promise.all(
    (await items.all()).map(async (item) => ({ id: await item.getAttribute("data-match-id"), box: (await item.boundingBox())! })),
  );
  return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => overlaps(a.box, b.box)).map((b) => `${a.id} × ${b.id}`));
};

const createdIds: string[] = [];
test.afterEach(async ({ request, token }) => {
  for (const id of createdIds.splice(0)) await deleteTournament(request, token, id);
});

test.describe("tournament layout", () => {
  test("decided bo3 and bo5 series don't overlap the matches next to them", async ({
    page,
    players,
    request,
    token,
    loggedIn,
  }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const tournament = await createTournament(request, token, `E2E Overlap w${testInfo.parallelIndex} ${Date.now()}`, players);
    createdIds.push(tournament.id);
    // Six players: two round-one matches, two byes. Decide both played ones, bo5 and bo3, full length.
    const played = tournament.matches.filter((m) => m.round === 0 && !m.isBye);
    expect(played).toHaveLength(2);
    const series: [number, number][][] = [
      [[11, 9], [9, 11], [11, 8], [7, 11], [12, 10]],
      [[11, 9], [9, 11], [11, 8]],
    ];
    for (const [i, match] of played.entries()) {
      const response = await request.put(`/backend/tournaments/${tournament.id}/matches/${match.id}`, {
        headers: authHeaders(token),
        data: { winnerId: match.playerOneId, scores: series[i], format: i === 0 ? "bo5" : "bo3" },
      });
      await expect(response).toBeOK();
    }

    await loggedIn();
    await page.goto(`/tournament/${tournament.id}`, { waitUntil: "domcontentloaded" });
    const bracket = page.getByTestId("bracket");
    const cards = bracket.locator("[data-match-id]");
    await expect(cards).toHaveCount(tournament.matches.length);
    await expect(bracket.getByText("12").first()).toBeVisible();
    expect(await overlapping(cards), "at the default text size").toEqual([]);

    // A larger default text size (WCAG 1.4.4) makes every card taller; the rows must grow with them.
    await page.addStyleTag({ content: "html { font-size: 125% !important; }" });
    expect(await overlapping(cards), "at 125% text size").toEqual([]);
  });

  test("the participant picker keeps its rows and its height as players are added", async ({ page, loggedIn }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loggedIn();
    await page.goto("/tournament", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /new tournament/i }).click();
    const dialog = page.getByRole("dialog");
    const list = dialog.getByRole("group", { name: "Players" });
    const rows = list.getByRole("checkbox");
    await expect(rows.nth(15)).toBeAttached();
    const rowHeight = (await rows.first().boundingBox())!.height;
    const listHeight = (await list.boundingBox())!.height;
    expect(rowHeight, "rows are tap-sized").toBeGreaterThanOrEqual(44);

    for (let i = 0; i < 16; i++) {
      await rows.nth(i).scrollIntoViewIfNeeded();
      await rows.nth(i).click();
    }
    await expect(dialog.getByText("16 selected")).toBeVisible();

    const heights = await rows.evaluateAll((els) => els.slice(0, 16).map((el) => el.getBoundingClientRect().height));
    expect(heights).toEqual(Array(16).fill(rowHeight));
    expect((await list.boundingBox())!.height, "the list doesn't shrink").toBeGreaterThanOrEqual(listHeight);
    // The dialog stays on screen, its primary action in reach.
    await expectOnScreen(page, dialog.getByRole("button", { name: /create tournament/i }));
  });
});

async function expectOnScreen(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
}
