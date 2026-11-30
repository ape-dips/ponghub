import { test, expect } from "./support/fixtures";
import { listStoredMatches, newestFirst } from "./support/matches";
import { expectRows, filterBy, historyRows, nameIndex } from "./support/history-page";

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
    await filterBy(page, "Filter player", winner);

    const stored = newestFirst(await listStoredMatches(request), winner.id);
    await expectRows(page, stored, nameIndex(...players));
    await expect(historyRows(page).first()).toContainText(`${winner.name} 11-7 ${loser.name}`);
    await expect(historyRows(page).first()).toContainText(`Winner: ${winner.name}`);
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

    await filterBy(page, "Filter player", a);
    await expect(clear).toBeEnabled();
    await expectRows(page, newestFirst(await listStoredMatches(request), a.id), names);
    await expect(historyRows(page).filter({ hasNotText: a.name })).toHaveCount(0);

    await filterBy(page, "And opponent", b);
    await expectRows(page, newestFirst(await listStoredMatches(request), a.id, b.id), names);
    await expect(historyRows(page).first()).toContainText(`${b.name} 13-11 ${a.name}`);

    await clear.click();
    await expect(page.getByRole("combobox", { name: "Filter player" })).toHaveValue("");
    await expect(page.getByRole("combobox", { name: "And opponent" })).toHaveValue("");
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
    await filterBy(page, "Filter player", a);

    await page.getByRole("combobox", { name: "Day filter" }).click();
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

  test("a day filter with no matches shows the empty state", async ({ page, players, record }) => {
    const [a, b] = players;
    await record(a, b, [11, 5]);
    // 40 days from now, the match recorded just now is outside "Last 30 days".
    await page.clock.setFixedTime(new Date(Date.now() + 40 * 86_400_000));
    await page.goto("/history");
    await filterBy(page, "Filter player", a);
    await page.getByRole("combobox", { name: "Day filter" }).click();
    await page.getByRole("option", { name: "Last 30 days" }).click();

    await expect(
      page.getByText("No matches found for the selected players. Try updating the filters above."),
    ).toBeVisible();
    await expect(historyRows(page)).toHaveCount(0);
  });

  test("Rematch opens the match page with both players preselected", async ({ page, players, record }) => {
    const [a, b] = players;
    const match = await record(a, b, [11, 4]);
    await page.goto("/history");
    await filterBy(page, "Filter player", a);
    await filterBy(page, "And opponent", b);
    await historyRows(page).first().getByRole("link", { name: `Rematch ${a.name} vs ${b.name}` }).click();

    await expect(page).toHaveURL(`/match?p1=${a.id}&p2=${b.id}`);
    const form = page.locator('[data-name="match-form"]');
    await expect(form.getByRole("combobox").first()).toHaveValue(a.name);
    await expect(form.getByRole("combobox").nth(1)).toHaveValue(b.name);
    expect(match.id).toBeGreaterThan(0);
  });
});
