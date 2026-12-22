import { test, expect } from "./support/fixtures";
import { listStoredMatches, newestFirst } from "./support/matches";
import { expectRows, filterBy, historyRows, nameIndex, rowAction, rowWinner } from "./support/history-page";

// Every test filters to its own players first: the page lists all matches, and
// the expected rows come from what the API stored for exactly those players.
//
// Serial, not parallel: these tests assert on matches they just recorded, and
// concurrent writers can still drop a stored match (#140). Rename to a plain
// *.spec.ts once #140 is fixed.

test.describe("match history", () => {
  test("a recorded match shows both players, the score and the winner", async ({ page, players, record, request }) => {
    const [winner, loser] = players;
    await record(winner, loser, [11, 7]);
    await page.goto("/history");
    await filterBy(page, "Player", winner);

    const stored = newestFirst(await listStoredMatches(request), winner.id);
    await expectRows(page, stored, nameIndex(...players));
    await expect(historyRows(page).first()).toContainText(`${winner.name} 11-7 ${loser.name}`);
    await expect(rowWinner(historyRows(page).first())).toHaveText(winner.name);
  });

  test("matches sit under a heading for their day and a row shows only the time (#434)", async ({
    page,
    players,
    record,
  }) => {
    const [a, b] = players;
    await record(a, b, [11, 9]);
    await page.goto("/history");
    await filterBy(page, "Player", a);

    const today = page.getByRole("heading", { level: 2, name: "Today" });
    await expect(today).toBeVisible();
    const row = page.getByRole("list", { name: "Matches, Today" }).getByRole("listitem").first();
    await expect(row).toHaveText(new RegExp(`^${a.name} 11-9 ${b.name} \\d{2}:\\d{2}$`));
    // The whole date stays one hover away.
    await expect(row.locator("time")).toHaveAttribute("title", /^\d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/);
  });

  test("filtering by player, then opponent, narrows the list; Clear filters restores it", async ({
    page,
    players,
    record,
    request,
  }) => {
    const [a, b, c, d] = players;
    await record(a, b, [11, 6]);
    await record(c, d, [11, 8]);
    await record(b, a, [13, 11]);
    await page.goto("/history");
    const names = nameIndex(...players);
    const clear = page.getByRole("button", { name: "Clear filters" });
    await expect(clear).toBeDisabled();

    await filterBy(page, "Player", a);
    await expect(clear).toBeEnabled();
    await expectRows(page, newestFirst(await listStoredMatches(request), a.id), names);
    await expect(historyRows(page).filter({ hasNotText: a.name })).toHaveCount(0);

    await filterBy(page, "Opponent", b);
    await expectRows(page, newestFirst(await listStoredMatches(request), a.id, b.id), names);
    await expect(historyRows(page).first()).toContainText(`${b.name} 13-11 ${a.name}`);

    await clear.click();
    await expect(page.getByRole("combobox", { name: "Player", exact: true })).toHaveValue("");
    await expect(page.getByRole("combobox", { name: "Opponent", exact: true })).toHaveValue("");
    await expect(clear).toBeDisabled();
    await expect(historyRows(page).filter({ hasText: `${c.name} 11-8 ${d.name}` }).first()).toBeVisible();
    await expect(historyRows(page).filter({ hasNotText: a.name }).first()).toBeVisible();
  });

  test("the day filter keeps today's matches and drops them once they are older", async ({
    page,
    players,
    record,
    request,
  }) => {
    const [a, b] = players;
    await record(a, b, [11, 5]);
    const names = nameIndex(...players);
    await page.goto("/history");
    await filterBy(page, "Player", a);

    await page.getByRole("combobox", { name: "Day", exact: true }).click();
    await page.getByRole("option", { name: "Last 7 days" }).click();
    const startOfWeek = new Date();
    startOfWeek.setHours(0, 0, 0, 0);
    startOfWeek.setDate(startOfWeek.getDate() - 6);
    const recent = newestFirst(await listStoredMatches(request), a.id).filter(
      (m) => Date.parse(m.recordedAt) >= startOfWeek.getTime(),
    );
    await expectRows(page, recent, names);
    await expect(historyRows(page).first()).toContainText(`${a.name} 11-5 ${b.name}`);
  });

  test("the full list shows 50 matches at a time; a new filter starts from the first page (#243)", async ({
    page,
    players,
    record,
    request,
  }) => {
    const [a, b] = players;
    await record(a, b, [11, 4]);
    const total = (await listStoredMatches(request)).length;
    // The seed alone has more than two pages; e2e runs only add to it.
    expect(total).toBeGreaterThan(100);
    await page.goto("/history");
    const showMore = page.getByRole("button", { name: "Show more" });

    await expect(historyRows(page)).toHaveCount(50);
    await expect(page.getByText(`Showing 50 of ${total} matches`)).toBeVisible();
    await showMore.click();
    await expect(historyRows(page)).toHaveCount(100);
    await expect(page.getByText(`Showing 100 of ${total} matches`)).toBeVisible();

    await filterBy(page, "Player", a);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(historyRows(page)).toHaveCount(50);
    await expect(showMore).toBeVisible();
  });

  test("a day filter with no matches shows the empty state", async ({ page, players, record }) => {
    const [a, b] = players;
    await record(a, b, [11, 5]);
    // 40 days from now, the match recorded just now is outside "Last 30 days".
    await page.clock.setFixedTime(new Date(Date.now() + 40 * 86_400_000));
    await page.goto("/history");
    await filterBy(page, "Player", a);
    await page.getByRole("combobox", { name: "Day", exact: true }).click();
    await page.getByRole("option", { name: "Last 30 days" }).click();

    await expect(
      page.getByText("No matches for these filters."),
    ).toBeVisible();
    await expect(historyRows(page)).toHaveCount(0);
  });

  test("Rematch opens the match page with both players preselected", async ({ page, players, record }) => {
    const [a, b] = players;
    const match = await record(a, b, [11, 4]);
    await page.goto("/history");
    await filterBy(page, "Player", a);
    await filterBy(page, "Opponent", b);
    await rowAction(historyRows(page).first(), "Rematch", a, b);

    await expect(page).toHaveURL(`/match?p1=${a.id}&p2=${b.id}`);
    const form = page.locator('[data-name="match-form"]');
    await expect(form.getByRole("combobox").first()).toHaveValue(a.name);
    await expect(form.getByRole("combobox").nth(1)).toHaveValue(b.name);
    expect(match.id).toBeGreaterThan(0);
  });
});

test.describe("match history on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the filters are one compact bar that filters by player, opponent and day", async ({
    page,
    players,
    record,
    request,
  }) => {
    const [a, b, c] = players;
    await record(a, b, [11, 3]);
    await record(c, a, [11, 9]);
    await page.goto("/history");
    const names = nameIndex(...players);

    const bar = page.getByRole("search", { name: "Filter matches" });
    const box = (await bar.boundingBox())!;
    // Two rows of 48px controls and a gap, not a tall card.
    expect(box.height).toBeLessThanOrEqual(112);
    expect(box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await filterBy(page, "Player", a);
    await expectRows(page, newestFirst(await listStoredMatches(request), a.id), names);
    await filterBy(page, "Opponent", c);
    await expectRows(page, newestFirst(await listStoredMatches(request), a.id, c.id), names);
    await expect(rowWinner(historyRows(page).first())).toHaveText(c.name);

    await bar.getByRole("combobox", { name: "Day", exact: true }).click();
    await page.getByRole("option", { name: "Today" }).click();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const today = newestFirst(await listStoredMatches(request), a.id, c.id).filter(
      (m) => Date.parse(m.recordedAt) >= startOfToday.getTime(),
    );
    await expectRows(page, today, names);

    await bar.getByRole("button", { name: "Clear filters" }).click();
    await expect(bar.getByRole("combobox", { name: "Player", exact: true })).toHaveValue("");
    await expect(bar.getByRole("combobox", { name: "Opponent", exact: true })).toHaveValue("");
    await expect(bar.getByRole("button", { name: "Clear filters" })).toBeDisabled();
  });

  test("the day heading stays under the header while you scroll that day's rows (#467)", async ({
    page,
    players,
    record,
  }) => {
    const [a, b] = players;
    for (let i = 0; i < 14; i++) await record(a, b, [11, i % 10]);
    await page.goto("/history");
    await filterBy(page, "Player", a);

    const today = page.getByRole("heading", { level: 2, name: "Today" });
    const rows = page.getByRole("list", { name: "Matches, Today" }).getByRole("listitem");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThanOrEqual(14);
    const header = (await page.locator("header").first().boundingBox())!;
    const headerBottom = header.y + header.height;
    const actions = (index: number) => rows.nth(index).getByRole("button", { name: `Actions for ${a.name} vs ${b.name}` });

    // Scroll until the day's last row is on screen: the heading has long left its place in the page.
    await rows.last().scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    await expect(today).toBeInViewport({ ratio: 1 });
    const box = (await today.boundingBox())!;
    expect(Math.abs(box.y - headerBottom)).toBeLessThanOrEqual(1);

    // A solid background, so rows don't show through, across the full width of the phone.
    expect(box.width).toBeGreaterThanOrEqual(390);
    const background = await today.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(background).not.toMatch(/rgba\(.*, 0\)|transparent/);

    // Keyboard focus on a row above the fold scrolls it clear of the heading, not under it.
    await actions(2).focus();
    const focused = (await actions(2).boundingBox())!;
    expect(focused.y).toBeGreaterThanOrEqual(box.y + box.height);

    // Its menu opens above the heading.
    await actions(2).click();
    const edit = page.getByRole("menuitem", { name: "Edit" });
    await expect(edit).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("menu")).toBeVisible();
    const menu = (await page.getByRole("menu").boundingBox())!;
    const probe = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("[role=menu]") !== null,
      { x: menu.x + 10, y: menu.y + 10 },
    );
    expect(probe).toBe(true);
  });

  test("each row has one 44px actions button; its menu offers Edit, Rematch and Delete", async ({
    page,
    players,
    record,
  }) => {
    const [a, b] = players;
    await record(a, b, [11, 6]);
    await page.goto("/history");
    await filterBy(page, "Player", a);
    await filterBy(page, "Opponent", b);
    const row = historyRows(page).first();

    await expect(row.getByRole("button")).toHaveCount(1);
    await expect(row.getByRole("link")).toHaveCount(0);
    const trigger = row.getByRole("button", { name: `Actions for ${a.name} vs ${b.name}` });
    const box = (await trigger.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);

    await trigger.click();
    await expect(page.getByRole("menuitem")).toHaveText(["Edit", "Rematch", "Delete"]);
    await page.getByRole("menuitem", { name: "Rematch" }).click();
    await expect(page).toHaveURL(`/match?p1=${a.id}&p2=${b.id}`);
  });
});
