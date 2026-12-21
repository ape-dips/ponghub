import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import type { ApiPlayer } from "./support/api";
import {
  createTournament,
  deleteTournament,
  expectedSeeding,
  getTournament,
  ratingsOf,
  spreadRatings,
  storedMatches,
} from "./support/tournament";
import { card, cardScores, expectNotPlayable, expectPlayable, finishRecording, openCreateDialog, recordSeries } from "./support/tournament-ui";

// Tournament writes go through the write lock (#193, guarded by
// tests/integration/concurrentWrites.test.ts), so this spec runs in parallel.
// Tournaments are not global state: each test names its own and
// deletes it afterwards, so repeated local runs do not pile them up.
//
// The series winner is derived from the games typed into the dialog, so the UI
// can't send a winner that contradicts the scores. The API's check for that
// (#137) is covered by the integration tests.

const createdIds: string[] = [];
test.afterEach(async ({ request, token }) => {
  for (const id of createdIds.splice(0)) await deleteTournament(request, token, id);
});

const tournamentIdFromUrl = (page: Page) => /\/tournament\/([\w-]+)$/.exec(page.url())![1];

test.describe("tournament bracket", () => {
  test("six players: seeding, byes, series, rounds and champion", async ({
    page,
    players,
    record,
    request,
    loggedIn,
  }, testInfo) => {
    await spreadRatings(record, request, players);
    const [s1, s2, s3, s4, s5, s6] = await expectedSeeding(request, players);
    const name = `E2E Cup w${testInfo.parallelIndex} ${Date.now()}`;

    await loggedIn();
    await page.goto("/tournament", { waitUntil: "domcontentloaded" });

    await test.step("create it from the dialog, with the seed preview in rating order", async () => {
      const dialog = await openCreateDialog(page);
      await dialog.getByLabel("Name", { exact: true }).fill(name);
      // Pick in reverse of seed order: seeding must come from ratings, not clicks.
      for (const player of [s6, s5, s4, s3, s2, s1]) {
        await dialog.getByRole("checkbox", { name: new RegExp(`^${player.name} \\d+ ELO$`) }).click();
      }
      await expect(dialog.getByText("6 selected")).toBeVisible();
      const seeds = dialog.getByRole("list", { name: "Seeds" }).getByRole("listitem");
      await expect(seeds).toHaveCount(6);
      for (const [i, player] of [s1, s2, s3, s4, s5, s6].entries()) {
        await expect(seeds.nth(i).locator("span").nth(0)).toHaveText(String(i + 1));
        await expect(seeds.nth(i).locator("span").nth(1)).toHaveText(player.name);
      }
      await dialog.getByRole("button", { name: "Create tournament" }).click();
      await expect(page).toHaveURL(/\/tournament\/[\w-]+$/);
    });
    const id = tournamentIdFromUrl(page);
    createdIds.push(id);

    await test.step("bracket: three rounds, two byes, top seeds waiting in round two", async () => {
      await expect(page.getByRole("heading", { name })).toBeVisible();
      await expect(page.getByText(/^6 players · /)).toBeVisible();
      await expect(page.getByText("Active", { exact: true })).toBeVisible();
      const bracket = page.getByTestId("bracket");
      for (const label of ["Quarterfinal", "Semifinal", "Final"]) {
        await expect(bracket.getByText(label, { exact: true })).toBeVisible();
      }
      // Seeds 1 and 2 skip round one; 4v5 and 3v6 are played.
      const byes = bracket.locator("div.border-dashed");
      await expect(byes).toHaveCount(2);
      await expect(byes.nth(0)).toContainText(s1.name);
      await expect(byes.nth(1)).toContainText(s2.name);
      await expect(byes.first()).toContainText("Bye");
      await expectPlayable(card(page, s4, s5));
      await expectPlayable(card(page, s3, s6));
      await expectNotPlayable(card(page, s1, null));
      await expectNotPlayable(card(page, s2, null));
      const tournament = await getTournament(request, id);
      expect(tournament?.participantIds).toEqual([s1, s2, s3, s4, s5, s6].map((p) => p.id));
    });

    await test.step("round one, best of 1: the higher seed wins 11-9", async () => {
      await recordSeries(page, card(page, s4, s5), [s4, s5], { checkRatings: true });
      await finishRecording(page);
      await expect(card(page, s4, s5)).toContainText("Edit result");
      expect(await cardScores(card(page, s4, s5))).toEqual(["11", "9"]);
      await expectPlayable(card(page, s1, s4));
    });

    await test.step("round one, best of 3: the 6 seed upsets the 3 seed 2-1", async () => {
      const dialog = await recordSeries(page, card(page, s3, s6), [s3, s6], {
        format: "Best of 3",
        games: [[11, 9], [7, 11], [8, 11]],
      });
      await expect(dialog.getByText("Series 1 – 2")).toBeVisible();
      await finishRecording(page);
      expect(await cardScores(card(page, s3, s6))).toEqual(["11", "7", "8", "9", "11", "11"]);
      await expectPlayable(card(page, s2, s6));
    });

    await test.step("semifinals: the 1 seed wins, the 6 seed upsets the 2 seed", async () => {
      await recordSeries(page, card(page, s1, s4), [s1, s4]);
      await finishRecording(page);
      await recordSeries(page, card(page, s2, s6), [s2, s6], { games: [[5, 11]] });
      await finishRecording(page);
      expect(await cardScores(card(page, s2, s6))).toEqual(["5", "11"]);
      await expectPlayable(card(page, s1, s6));
      await expect(page.getByRole("region", { name: "Champion" })).toHaveCount(0);
    });

    await test.step("third place: the semifinal losers, apart from the bracket's lines", async () => {
      const third = page.getByTestId("third-place");
      await expect(third.getByRole("heading", { name: "Third place" })).toBeVisible();
      await expectPlayable(card(page, s4, s2, third));
    });

    await test.step("final, best of 3: the champion is shown", async () => {
      await recordSeries(page, card(page, s1, s6), [s1, s6], { format: "Best of 3", games: [[11, 6], [11, 8]], checkRatings: true });
      await finishRecording(page);
      const winnerCard = page.getByRole("dialog");
      await expect(winnerCard.getByRole("heading", { name: "Champion" })).toBeAttached();
      await expect(winnerCard.getByText(s1.name, { exact: true })).toBeVisible();
      await expect(winnerCard.getByText(name, { exact: true })).toBeVisible();
      await winnerCard.getByRole("button", { name: "Close", exact: true }).click();
      await expect(page.getByRole("region", { name: "Champion" })).toContainText(s1.name);
      expect(await cardScores(card(page, s1, s6))).toEqual(["11", "11", "6", "8"]);
      // Third place is still to play, so it isn't over yet.
      await expect(page.getByText("Active", { exact: true })).toBeVisible();
    });

    await test.step("third place after the final: the 2 seed takes it and the tournament is over", async () => {
      await recordSeries(page, card(page, s4, s2), [s4, s2], { games: [[9, 11]] });
      await finishRecording(page);
      await expect(page.getByRole("dialog")).toHaveCount(0); // the champion was already named
      await expect(page.getByText("Completed", { exact: true })).toBeVisible();
    });

    await test.step("results show up in the games recorded, ratings and history", async () => {
      const tournament = (await getTournament(request, id))!;
      expect(tournament).toMatchObject({ status: "completed", winnerId: s1.id });
      const recorded = tournament.matches.flatMap((m) => m.matchRecordIds ?? []);
      expect(recorded).toHaveLength(1 + 3 + 1 + 1 + 2 + 1);
      // Stored scores follow the match's own player order, so read them per player.
      const stored = await storedMatches(request);
      const upsetIds = tournament.matches.find((m) => m.id === "r0m3")?.matchRecordIds ?? [];
      const upsetGames = stored.filter((m) => upsetIds.includes(m.id)).sort((x, y) => x.id - y.id);
      expect(upsetGames.map((m) => [m.scores[m.playerIds.indexOf(s3.id)], m.scores[m.playerIds.indexOf(s6.id)]])).toEqual([
        [11, 9],
        [7, 11],
        [8, 11],
      ]);
      const ratings = await ratingsOf(request, players);
      expect(Math.max(...(ratings.values() as Iterable<number>))).toBe(ratings.get(s1.id));
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByText("Completed", { exact: true })).toBeVisible();
      await page.goto("/history", { waitUntil: "domcontentloaded" });
      await expect(page.getByText(`${s3.name} 11-9 ${s6.name}`).first()).toBeVisible();
      await expect(page.getByText(`${s1.name} 11-8 ${s6.name}`).first()).toBeVisible();
    });

    await test.step("the list shows it as completed with its winner", async () => {
      await page.goto("/tournament", { waitUntil: "domcontentloaded" });
      const row = page.getByRole("link").filter({ hasText: name });
      await expect(row).toContainText("Completed");
      await expect(row).toContainText("6 players");
      await expect(row).toContainText(`Winner: ${s1.name}`);
    });

    await test.step("deleting it removes it from the list", async () => {
      await page.getByRole("link").filter({ hasText: name }).click();
      await page.getByRole("button", { name: "Delete tournament" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
      await expect(page).toHaveURL(/\/tournament$/);
      await expect(page.getByRole("link").filter({ hasText: name })).toHaveCount(0);
    });
  });

  test("editing a played result clears the rounds that depended on it", async ({
    page,
    players,
    record,
    request,
    token,
    loggedIn,
  }, testInfo) => {
    const four = players.slice(0, 4);
    await spreadRatings(record, request, players);
    const [s1, s2, s3, s4] = await expectedSeeding(request, four);
    const tournament = await createTournament(request, token, `E2E Edit w${testInfo.parallelIndex} ${Date.now()}`, four);
    createdIds.push(tournament.id);

    await loggedIn();
    await page.goto(`/tournament/${tournament.id}`, { waitUntil: "domcontentloaded" });
    // Bracket order for four: 1v4 and 2v3 feed the final.
    await recordSeries(page, card(page, s1, s4), [s1, s4]);
    await finishRecording(page);
    await recordSeries(page, card(page, s2, s3), [s2, s3]);
    await finishRecording(page);
    await recordSeries(page, card(page, s4, s3), [s4, s3]);
    await finishRecording(page);
    await recordSeries(page, card(page, s1, s2), [s1, s2]);
    await finishRecording(page);
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    const played = (await getTournament(request, tournament.id))!;
    expect(played).toMatchObject({ status: "completed", winnerId: s1.id });
    expect(played.matches.find((m) => m.id === "r1m0")!.matchRecordIds).toHaveLength(1);
    // Match ids are reused after a delete, so compare games per pair, not ids.
    const gamesBetween = async (a: ApiPlayer, b: ApiPlayer) =>
      (await storedMatches(request)).filter(
        (m) => m.playerIds.includes(a.id) && m.playerIds.includes(b.id),
      ).length;
    const finalGamesBefore = await gamesBetween(s1, s2);
    const thirdGamesBefore = await gamesBetween(s4, s3);
    const upsetGamesBefore = await gamesBetween(s1, s4);

    // The 4 seed beat the 1 seed after all: 5-11.
    await card(page, s1, s4).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").nth(0).fill("5");
    await dialog.getByRole("textbox").nth(1).fill("11");
    await dialog.getByRole("button", { name: "Update result" }).click();
    await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();
    await finishRecording(page);

    await expect(page.getByRole("region", { name: "Champion" })).toHaveCount(0);
    expect(await cardScores(card(page, s1, s4))).toEqual(["5", "11"]);
    await expectPlayable(card(page, s4, s2));
    await expect(card(page, s1, s2)).toHaveCount(0);
    const edited = (await getTournament(request, tournament.id))!;
    expect(edited.status).toBe("active");
    expect(edited.winnerId).toBeUndefined();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Active", { exact: true })).toBeVisible();
    // The stale final game was deleted; the replaced 1v4 game was swapped for the new one.
    expect(await gamesBetween(s1, s2)).toBe(finalGamesBefore - 1);
    // Third place now has the 1 seed in it, so its old result is gone too.
    expect(await gamesBetween(s4, s3)).toBe(thirdGamesBefore - 1);
    await expectPlayable(card(page, s1, s3, page.getByTestId("third-place")));
    expect(await gamesBetween(s1, s4)).toBe(upsetGamesBefore);
    const newest = (await storedMatches(request))
      .filter((m) => m.playerIds.includes(s1.id) && m.playerIds.includes(s4.id))
      .sort((a, b) => b.id - a.id)[0];
    expect(newest).toMatchObject({ winnerId: s4.id, scores: [5, 11] });
  });

  test("the status badge reads Completed as soon as the final is recorded (#197)", async ({
    page,
    players,
    request,
    token,
    loggedIn,
  }, testInfo) => {
    const [one, two] = players;
    const tournament = await createTournament(request, token, `E2E Badge w${testInfo.parallelIndex} ${Date.now()}`, [one, two]);
    createdIds.push(tournament.id);
    // The dialog prefills an 11-9 win for player one, the top seed. Seeding goes by
    // rating, and these players keep their matches from earlier tests, so either can be
    // the top seed: take it from the bracket the server built, not the fixture order.
    const final = tournament.matches.find((m) => !m.isBye)!;
    const topSeed = [one, two].find((p) => p.id === final.playerOneId)!;
    await loggedIn();
    await page.goto(`/tournament/${tournament.id}`, { waitUntil: "domcontentloaded" });
    await recordSeries(page, card(page, one, two), [one, two]);
    await finishRecording(page);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("region", { name: "Champion" })).toContainText(topSeed.name);
    await expect(page.getByText("Completed", { exact: true })).toBeVisible({ timeout: 3_000 });
  });

  test("signed-out visitors see the bracket but cannot record", async ({
    page,
    players,
    record,
    request,
    token,
  }, testInfo) => {
    const four = players.slice(0, 4);
    await spreadRatings(record, request, players);
    const [s1, , , s4] = await expectedSeeding(request, four);
    const tournament = await createTournament(request, token, `E2E Public w${testInfo.parallelIndex} ${Date.now()}`, four);
    createdIds.push(tournament.id);

    await page.goto(`/tournament/${tournament.id}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: tournament.name })).toBeVisible();
    await expect(page.getByText("Sign in to record match results.")).toBeVisible();
    await expectNotPlayable(card(page, s1, s4));
    await expect(page.getByRole("button", { name: "Delete tournament" })).toHaveCount(0);
    // The hint's Sign in opens the sign-in dialog, so a phone needn't go back up to the header (#419).
    await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("tapping a score selects it, so typing replaces the prefilled number", async ({
    page,
    players,
    request,
    token,
    loggedIn,
  }, testInfo) => {
    const [one, two] = players;
    const tournament = await createTournament(request, token, `E2E Score entry w${testInfo.parallelIndex} ${Date.now()}`, [one, two]);
    createdIds.push(tournament.id);
    const final = tournament.matches.find((m) => !m.isBye)!;
    const [p1, p2] = [final.playerOneId, final.playerTwoId].map((id) => players.find((p) => p.id === id)!);

    await loggedIn();
    await page.goto(`/tournament/${tournament.id}`, { waitUntil: "domcontentloaded" });
    await expectPlayable(card(page, p1, p2));
    await card(page, p1, p2).click();
    const dialog = page.getByRole("dialog");
    const [first, second] = [dialog.getByRole("textbox").nth(0), dialog.getByRole("textbox").nth(1)];
    await expect(first).toHaveValue("11");
    await expect(second).toHaveValue("9");

    // A keyboard: tap the 9 and type 7. It used to read 97.
    await second.click();
    await page.keyboard.type("7");
    await expect(second).toHaveValue("7");
    // A phone keyboard sends text, not key presses.
    await first.click();
    await page.keyboard.insertText("4");
    await expect(first).toHaveValue("4");
    await second.click();
    await page.keyboard.type("11");
    await expect(second).toHaveValue("11");

    // Tab and Shift+Tab move between the boxes and on to the buttons, both ways.
    // From the second box both used to do nothing.
    await page.keyboard.press("Shift+Tab");
    await expect(first).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(second).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Save result" })).toBeFocused();

    await dialog.getByRole("button", { name: "Save result" }).click();
    await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();
    await finishRecording(page);
    expect(await cardScores(card(page, p1, p2))).toEqual(["4", "11"]);
  });
});
