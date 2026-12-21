import { test, expect } from "./support/fixtures";
import { authHeaders } from "./support/api";
import { deleteTournament, expectedSeeding, getTournament, spreadRatings } from "./support/tournament";
import { card, finishRecording, openCreateDialog, recordSeries } from "./support/tournament-ui";

// Groups + knockout on a phone (#222, backend #221): create it through the
// dialog, record a group match, watch the table, then finish the groups and
// see the knockout fill. Each test names its own tournament and deletes it.

const createdIds: string[] = [];
test.afterEach(async ({ request, token }) => {
  for (const id of createdIds.splice(0)) await deleteTournament(request, token, id);
});

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("groups tournament on a phone: create, record a group match, standings, knockout", async ({
  page,
  players,
  record,
  request,
  token,
  loggedIn,
}, testInfo) => {
  await spreadRatings(record, request, players);
  const [s1, s2] = await expectedSeeding(request, players);
  const name = `E2E Groups w${testInfo.parallelIndex} ${Date.now()}`;

  await loggedIn();
  await page.goto("/tournament", { waitUntil: "domcontentloaded" });

  await test.step("create it: six players make two groups of three, the top two seeds heading them", async () => {
    const dialog = await openCreateDialog(page);
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    await dialog.getByRole("radio", { name: "Groups + knockout" }).click();
    for (const player of players) {
      await dialog.getByRole("checkbox", { name: new RegExp(`^${player.name} \\d+ ELO$`) }).click();
    }
    await expect(dialog.getByText("2 groups of 3 · 4 advance")).toBeVisible();
    await expect(dialog.getByText("The top 2 seeds head one group each. The rest are drawn at random when you create the tournament.")).toBeVisible();
    const groups = dialog.getByRole("list", { name: "Groups" }).getByRole("listitem");
    // Only the top seeds are known before the draw.
    await expect(groups).toHaveText([`Group A${s1.name}+2 drawn`, `Group B${s2.name}+2 drawn`]);
    await dialog.getByRole("button", { name: "Create tournament" }).click();
    await expect(page).toHaveURL(/\/tournament\/[\w-]+$/);
  });
  const id = /\/tournament\/([\w-]+)$/.exec(page.url())![1];
  createdIds.push(id);
  // The draw: who else is in each group, in seed order.
  const drawn = (await getTournament(request, id))!.groups!;
  const byId = (playerId: number) => players.find((p) => p.id === playerId)!;
  const [a2, b2] = [byId(drawn[0].playerIds[1]), byId(drawn[1].playerIds[1])];

  const groupA = page.locator('section[data-group="A"]');
  const rowOf = (playerId: number) => groupA.locator(`tr[data-player-id="${playerId}"]`);

  await test.step("the group stage opens first, with every table at zero", async () => {
    expect(drawn.map((g) => g.playerIds[0])).toEqual([s1.id, s2.id]);
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Groups" })).toBeChecked();
    await expect(groupA.getByRole("heading", { name: "Group A" })).toBeVisible();
    await expect(groupA.locator("tbody tr")).toHaveCount(3);
    await expect(groupA.getByText("0/3 played")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Up next" })).toBeVisible();
  });

  await test.step("record a group match: the winner tops the table", async () => {
    const tournament = (await getTournament(request, id))!;
    const first = tournament.matches.find((m) => m.id === "gAm0")!;
    const [one, two] = [first.playerOneId, first.playerTwoId].map((pid) => players.find((p) => p.id === pid)!);
    // A best of 1 defaults to 11-9 for player one.
    await recordSeries(page, card(page, one, two, groupA), [one, two]);
    await finishRecording(page);
    await expect(groupA.getByText("1/3 played")).toBeVisible();
    await expect(groupA.locator("tbody tr").first()).toHaveAttribute("data-player-id", String(one.id));
    // Phone columns (at most four, docs/design-principles.md): rank, player, W, point difference.
    await expect(rowOf(one.id).locator("td:visible")).toHaveText(["1", one.name, "1", "+2"]);
    await expect(rowOf(two.id).locator("td:visible")).toHaveText(["3", two.name, "0", "-2"]);
  });

  await test.step("the knockout waits for the group places", async () => {
    await page.getByRole("radio", { name: "Knockout" }).click();
    const rounds = page.getByTestId("rounds");
    await expect(rounds.locator("[data-match-id]").first()).toContainText("A1");
    await expect(rounds.locator("[data-match-id]").first()).toContainText("B2");
  });

  const playGroup = async (prefix: string) => {
    const tournament = (await getTournament(request, id))!;
    for (const match of tournament.matches.filter((m) => m.id.startsWith(prefix) && m.winnerId === undefined)) {
      // The better seed (player one) wins every group match.
      const response = await request.put(`/backend/tournaments/${id}/matches/${match.id}`, {
        headers: authHeaders(token),
        data: { winnerId: match.playerOneId, scores: [[11, 5]], format: "bo1" },
      });
      await expect(response).toBeOK();
    }
    await page.reload({ waitUntil: "domcontentloaded" });
  };

  await test.step("a finished group puts its two in the knockout, the other group's places still labelled", async () => {
    await playGroup("gA");
    await page.getByRole("radio", { name: "Knockout" }).click();
    const matches = page.getByTestId("rounds").locator("[data-match-id]");
    await expect(matches.nth(0)).toContainText(s1.name);
    await expect(matches.nth(0)).toContainText("B2");
    await expect(matches.nth(1)).toContainText("B1");
    await expect(matches.nth(1)).toContainText(a2.name);
    // The knockout opens only once every group is done.
    await expect(page.getByTestId("rounds")).not.toContainText("Record match");
  });

  await test.step("once every group match is decided, the knockout fills and opens", async () => {
    await playGroup("g");
    await expect(page.getByRole("radio", { name: "Knockout" })).toBeChecked();
    const rounds = page.getByTestId("rounds");
    await expect(rounds.locator("[data-match-id]")).toHaveCount(2);
    // A1 v B2 and B1 v A2, with seeds 1 and 2 in opposite halves. The better
    // seed won every match, so each group's runner-up is its second seed.
    await expect(card(page, s1, b2, rounds)).toBeVisible();
    await expect(card(page, s2, a2, rounds)).toBeVisible();
    await page.getByRole("radio", { name: "Groups" }).click();
    // Seed 1 sat out the first match (gAm0 is seeds 2 and 3) and won both of theirs 11-5.
    await expect(rowOf(s1.id).locator("td:visible")).toHaveText(["1", s1.name, "2", "+12"]);
  });
});

test("group matches in any order (#238): no queue, any match playable, open matches listed first", async ({
  page,
  players,
  request,
  loggedIn,
}, testInfo) => {
  const four = players.slice(0, 4);
  const name = `E2E Any order w${testInfo.parallelIndex} ${Date.now()}`;

  await loggedIn();
  await page.goto("/tournament", { waitUntil: "domcontentloaded" });
  const dialog = await openCreateDialog(page);
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByRole("radio", { name: "Groups + knockout" }).click();
  await expect(dialog.getByRole("radio", { name: "In rounds" })).toBeChecked();
  await dialog.getByRole("radio", { name: "Any order" }).click();
  for (const player of four) {
    await dialog.getByRole("checkbox", { name: new RegExp(`^${player.name} \\d+ ELO$`) }).click();
  }
  await dialog.getByRole("button", { name: "Create tournament" }).click();
  await expect(page).toHaveURL(/\/tournament\/[\w-]+$/);
  const id = /\/tournament\/([\w-]+)$/.exec(page.url())![1];
  createdIds.push(id);

  const tournament = (await getTournament(request, id))!;
  expect(tournament.anyOrder).toBe(true);
  const groupA = page.locator('section[data-group="A"]');
  const listed = groupA.getByRole("list", { name: "Group A matches" }).locator("[data-match-id]");

  await expect(groupA.getByText("0/6 played")).toBeVisible();
  await expect(page.getByText("Top 2 in each group advance. Group matches can be played in any order.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Up next" })).toHaveCount(0);
  await expect(listed.first()).toHaveAttribute("data-match-id", "gAm0");

  // The last round's match first: nothing has to be played before it.
  const last = tournament.matches.find((m) => m.id === "gAm5")!;
  const [one, two] = [last.playerOneId, last.playerTwoId].map((pid) => four.find((p) => p.id === pid)!);
  await recordSeries(page, card(page, one, two, groupA), [one, two]);
  await finishRecording(page);
  await expect(groupA.getByText("1/6 played")).toBeVisible();
  await expect(listed.last()).toHaveAttribute("data-match-id", "gAm5");
  await expect(listed.first()).toHaveAttribute("data-match-id", "gAm0");
  await expect(groupA.locator("tbody tr").first()).toHaveAttribute("data-player-id", String(one.id));
});
