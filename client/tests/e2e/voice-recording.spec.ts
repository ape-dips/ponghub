import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { listMatches, type ApiPlayer } from "./support/api";
import { expectNoA11yViolations } from "./support/axe";

// The wall tablet (/match/voice). Chromium's fake microphone stands in for a
// voice, and the transcript Azure would return is injected by answering
// /backend/voice with the real /backend/voice/interpret for a given sentence.
// So everything but the speech-to-text call is real: the recorder, the rules
// reading the sentence against the roster, the countdown and the saved matches.
// Batches are answered with a fixed list instead: e2e has no LLM.

test.use({
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

type StoredMatch = { id: number; playerIds: [number, number]; winnerId: number; scores: [number, number] };
type Heard = { winner: ApiPlayer; loser: ApiPlayer; score: [number, number] };

const matchesBetween = async (page: Page, one: ApiPlayer, two: ApiPlayer) =>
  ((await listMatches(page.request)) as StoredMatch[])
    .filter((m) => m.playerIds.includes(one.id) && m.playerIds.includes(two.id))
    .sort((a, b) => a.id - b.id);

const stored = ({ winner, loser, score }: Heard) => ({ playerIds: [winner.id, loser.id], winnerId: winner.id, scores: score });

/** Makes the next recording "say" `sentence`. */
const willHear = async (page: Page, sentence: string) => {
  await page.route("**/backend/voice", async (route) => {
    const response = await route.fetch({
      url: route.request().url().replace(/\/backend\/voice$/, "/backend/voice/interpret"),
      headers: { ...route.request().headers(), "content-type": "application/json" },
      postData: JSON.stringify({ transcript: sentence }),
    });
    await route.fulfill({ response });
  });
};

/** Makes the next recording "say" several matches in one go. */
const willHearBatch = async (page: Page, matches: Heard[]) => {
  await page.route("**/backend/voice", (route) =>
    route.fulfill({
      json: {
        transcript: "en hel runde",
        reason: null,
        proposals: matches.map(({ winner, loser, score }) => ({
          winnerId: winner.id,
          loserId: loser.id,
          winnerScore: score[0],
          loserScore: score[1],
          source: "llm",
        })),
      },
    }),
  );
};

const listening = (page: Page) => page.getByRole("button", { name: "Listening Tap to stop" });

/** Taps Record, then taps the listening screen to stop. */
const speak = async (page: Page) => {
  await page.getByRole("button", { name: "Record" }).click();
  await expect(listening(page)).toBeVisible();
  await listening(page).click();
};

const open = async (page: Page, loggedIn: () => Promise<void>) => {
  await page.clock.install();
  await loggedIn();
  await page.goto("/match/voice");
  await expect(page.getByRole("heading", { level: 1, name: "Record by Voice" })).toBeVisible();
};

const countPosts = (page: Page) => {
  const posts = { count: 0 };
  page.on("request", (r) => {
    if (r.url().endsWith("/backend/matches") && r.method() === "POST") posts.count++;
  });
  return posts;
};

test.describe("recording a match by voice", () => {
  test("the match form links to recording by voice", async ({ page }) => {
    await page.goto("/match");
    await page.getByRole("main").getByRole("link", { name: "Record by voice" }).click();
    await expect(page).toHaveURL(/\/match\/voice$/);
    await expect(page.getByRole("button", { name: "Record" })).toBeVisible();
  });

  test("shows the result, counts down, records it and is ready for the next", async ({ page, players, loggedIn }) => {
    const [winner, loser] = players;
    const before = (await matchesBetween(page, winner, loser)).length;
    await open(page, loggedIn);
    await willHear(page, `${loser.name} tapte mot ${winner.name} seks elleve`);

    await page.getByRole("button", { name: "Record" }).click();
    await expect(listening(page)).toBeVisible();
    await expect(page.getByText("Tap to stop")).toBeVisible();
    await expectNoA11yViolations(page);
    await listening(page).click();

    const result = page.getByRole("region", { name: "Result" });
    await expect(result).toContainText(winner.name);
    await expect(result).toContainText("11–6");
    await expect(result).toContainText(loser.name);
    await expect(result).toContainText("Saving in 5 s");
    await expect(page.getByText(`“${loser.name} tapte mot ${winner.name} seks elleve”`)).toBeVisible();
    await expectNoA11yViolations(page);

    const posted = page.waitForResponse((r) => r.url().endsWith("/backend/matches") && r.request().method() === "POST");
    await page.clock.runFor(5_000);
    expect((await posted).status()).toBe(201);

    // Straight back to Record, with what was saved and Undo next to it.
    await expect(page.getByRole("button", { name: "Record" })).toBeEnabled();
    await expect(page.getByText(`Saved ${winner.name} 11–6 ${loser.name}`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(result).toBeHidden();

    const matches = await matchesBetween(page, winner, loser);
    expect(matches).toHaveLength(before + 1);
    expect(matches.at(-1)).toMatchObject(stored({ winner, loser, score: [11, 6] }));

    // Undo lasts ten seconds.
    await page.clock.runFor(10_000);
    await expect(page.getByRole("button", { name: "Undo" })).toBeHidden();
  });

  test("Save records it at once", async ({ page, players, loggedIn }) => {
    const [, , one, two] = players;
    const before = (await matchesBetween(page, one, two)).length;
    await open(page, loggedIn);
    await willHear(page, `${one.name} slo ${two.name} 11-7`);

    await speak(page);
    await expect(page.getByRole("region", { name: "Result" })).toContainText("11–7");
    const posted = page.waitForResponse((r) => r.url().endsWith("/backend/matches") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    expect((await posted).status()).toBe(201);
    await expect(page.getByText(`Saved ${one.name} 11–7 ${two.name}`)).toBeVisible();
    expect(await matchesBetween(page, one, two)).toHaveLength(before + 1);
  });

  test("Cancel during the countdown records nothing", async ({ page, players, loggedIn }) => {
    const [, , one, two] = players;
    const before = (await matchesBetween(page, one, two)).length;
    await open(page, loggedIn);
    await willHear(page, `${one.name} slo ${two.name} 11-4`);
    const posts = countPosts(page);

    await speak(page);
    await expect(page.getByRole("region", { name: "Result" })).toContainText("11–4");
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.clock.runFor(10_000);

    await expect(page.getByRole("button", { name: "Record" })).toBeVisible();
    expect(posts.count).toBe(0);
    expect(await matchesBetween(page, one, two)).toHaveLength(before);
  });

  test("Edit opens the match form filled in with what was heard", async ({ page, players, loggedIn }) => {
    const [one, two] = players;
    await open(page, loggedIn);
    await willHear(page, `${one.name} slo ${two.name} 12-10`);

    await speak(page);
    await page.getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog", { name: "Record match" });
    await expect(dialog.getByRole("combobox").first()).toHaveValue(one.name);
    await expect(dialog.getByRole("combobox").nth(1)).toHaveValue(two.name);
    await expect(dialog.getByRole("textbox", { name: "Player one score" })).toHaveValue("12");
    await expect(dialog.getByRole("textbox", { name: "Player two score" })).toHaveValue("10");

    // Editing stops the countdown: nothing is saved behind the dialog.
    const posts = countPosts(page);
    await page.clock.runFor(10_000);
    expect(posts.count).toBe(0);
  });

  test("a sentence it can't read says why, with what it heard", async ({ page, loggedIn }) => {
    await open(page, loggedIn);
    await willHear(page, "Noen slo noen 11-6");

    await speak(page);
    await expect(page.getByText("Could not tell who played")).toBeVisible();
    await expect(page.getByText("“Noen slo noen 11-6”")).toBeVisible();
    await expect(page.getByRole("button", { name: "Record" })).toBeEnabled();
    await expectNoA11yViolations(page);
  });

  test("Undo after saving removes the match", async ({ page, players, loggedIn }) => {
    const [, , one, two] = players;
    const before = (await matchesBetween(page, one, two)).length;
    await open(page, loggedIn);
    await willHear(page, `${two.name} slo ${one.name} 11-9`);

    await speak(page);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(`Saved ${two.name} 11–9 ${one.name}`)).toBeVisible();
    expect(await matchesBetween(page, one, two)).toHaveLength(before + 1);

    const deleted = page.waitForResponse((r) => r.request().method() === "DELETE");
    await page.getByRole("button", { name: "Undo" }).click();
    expect((await deleted).ok()).toBe(true);
    await expect(page.getByText("Match removed")).toBeVisible();
    expect(await matchesBetween(page, one, two)).toHaveLength(before);
  });
});

test.describe("recording several matches in one go", () => {
  test("lists every match, counts down once and saves them in order", async ({ page, players, loggedIn }) => {
    const [a, b] = players;
    const heard: Heard[] = [
      { winner: a, loser: b, score: [11, 4] },
      { winner: a, loser: b, score: [11, 8] },
      { winner: b, loser: a, score: [11, 5] },
    ];
    const before = (await matchesBetween(page, a, b)).length;
    await open(page, loggedIn);
    await willHearBatch(page, heard);
    // Time moves only when the test runs the clock (the recorder counts audio samples, not timers).
    await page.clock.pauseAt(Date.now() + 500);
    const posts = countPosts(page);

    await speak(page);
    const batch = page.getByRole("region", { name: "3 matches" });
    await expect(batch.getByRole("listitem")).toHaveCount(3);
    await expect(batch.getByRole("listitem").nth(2)).toContainText(`${b.name}11–5${a.name}`);
    // Five seconds, plus one for each extra match.
    await expect(batch).toContainText("Saving in 7 s");
    await page.clock.runFor(6_500);
    expect(posts.count).toBe(0);
    await page.clock.runFor(500);
    await expect(page.getByText("Saved 3 matches")).toBeVisible();
    await expect(page.getByRole("button", { name: "Record" })).toBeEnabled();
    const matches = await matchesBetween(page, a, b);
    expect(matches).toHaveLength(before + 3);
    expect(matches.slice(-3)).toMatchObject(heard.map(stored));
  });

  test("a removed match is left out and the rest are saved", async ({ page, players, loggedIn }) => {
    const [, , c, d] = players;
    const heard: Heard[] = [
      { winner: c, loser: d, score: [11, 2] },
      { winner: d, loser: c, score: [11, 3] },
      { winner: c, loser: d, score: [12, 10] },
    ];
    const before = (await matchesBetween(page, c, d)).length;
    await open(page, loggedIn);
    await willHearBatch(page, heard);

    await speak(page);
    await page.getByRole("button", { name: `Remove ${d.name} 11–3 ${c.name}` }).click();
    const batch = page.getByRole("region", { name: "2 matches" });
    await expect(batch.getByRole("listitem")).toHaveCount(2);
    await expect(batch).toContainText("Save when the list is right");
    await expectNoA11yViolations(page);
    // Changing the batch stops the countdown: it waits for Save.
    const posts = countPosts(page);
    await page.clock.runFor(10_000);
    expect(posts.count).toBe(0);

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved 2 matches")).toBeVisible();
    const matches = await matchesBetween(page, c, d);
    expect(matches).toHaveLength(before + 2);
    expect(matches.slice(-2)).toMatchObject([stored(heard[0]), stored(heard[2])]);
  });

  test("tapping a match changes it in the match form before saving", async ({ page, players, loggedIn }) => {
    const [a, , c] = players;
    const heard: Heard[] = [
      { winner: a, loser: c, score: [11, 6] },
      { winner: c, loser: a, score: [11, 8] },
    ];
    const before = (await matchesBetween(page, a, c)).length;
    await open(page, loggedIn);
    await willHearBatch(page, heard);

    await speak(page);
    await page.getByRole("button", { name: `${c.name} 11–8 ${a.name}`, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Change match" });
    await expect(dialog.getByRole("textbox", { name: "Player two score" })).toHaveValue("8");
    await dialog.getByRole("textbox", { name: "Player two score" }).fill("9");
    await dialog.getByRole("button", { name: "Use this result" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("region", { name: "2 matches" })).toContainText("11–9");

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved 2 matches")).toBeVisible();
    const matches = await matchesBetween(page, a, c);
    expect(matches).toHaveLength(before + 2);
    expect(matches.slice(-2)).toMatchObject([stored(heard[0]), stored({ ...heard[1], score: [11, 9] })]);
  });

  test("Undo after a batch removes every match it saved", async ({ page, players, loggedIn }) => {
    const [, b, , d] = players;
    const heard: Heard[] = [
      { winner: b, loser: d, score: [11, 1] },
      { winner: d, loser: b, score: [11, 9] },
      { winner: b, loser: d, score: [13, 11] },
    ];
    const before = (await matchesBetween(page, b, d)).length;
    await open(page, loggedIn);
    await willHearBatch(page, heard);

    await speak(page);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved 3 matches")).toBeVisible();
    expect(await matchesBetween(page, b, d)).toHaveLength(before + 3);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("3 matches removed")).toBeVisible();
    expect(await matchesBetween(page, b, d)).toHaveLength(before);
  });
});

test.describe("asking which player a shared first name meant", () => {
  /** Makes the next recording "say" a first name two players share, as the rules or the LLM would propose it. */
  const willHearShared = async (page: Page, proposals: object[]) => {
    await page.route("**/backend/voice", (route) =>
      route.fulfill({ json: { transcript: "slo Morten", reason: null, proposals: proposals.map((p) => ({ ...p, source: "rules" })) } }),
    );
  };

  test("waits for the pick, then counts down and saves the player picked", async ({ page, players, loggedIn }) => {
    const [winner, notHim, him] = players;
    const before = (await matchesBetween(page, winner, him)).length;
    await open(page, loggedIn);
    await willHearShared(page, [{ winnerId: winner.id, loserId: 0, winnerScore: 11, loserScore: 6, choices: { loser: [notHim.id, him.id] } }]);
    const posts = countPosts(page);

    await speak(page);
    const result = page.getByRole("region", { name: "Result" });
    const which = result.getByRole("group", { name: /^Which / });
    await expect(which.getByRole("button")).toHaveText([notHim.name, him.name]);
    await expect(result).toContainText("Tap who played. It saves 5 s after.");
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await expectNoA11yViolations(page);
    // Nothing saves while it waits.
    await page.clock.runFor(10_000);
    expect(posts.count).toBe(0);

    await which.getByRole("button", { name: him.name }).click();
    await expect(which).toBeHidden();
    await expect(result).toContainText("Saving in 5 s");
    await page.clock.runFor(5_000);
    await expect(page.getByText(`Saved ${winner.name} 11–6 ${him.name}`)).toBeVisible();
    const matches = await matchesBetween(page, winner, him);
    expect(matches).toHaveLength(before + 1);
    expect(matches.at(-1)).toMatchObject(stored({ winner, loser: him, score: [11, 6] }));
  });

  test("one pick answers every match in the recording that named them", async ({ page, players, loggedIn }) => {
    const [a, notHim, him] = players;
    await open(page, loggedIn);
    const shared = [notHim.id, him.id];
    await willHearShared(page, [
      { winnerId: a.id, loserId: 0, winnerScore: 11, loserScore: 4, choices: { loser: shared } },
      { winnerId: 0, loserId: a.id, winnerScore: 11, loserScore: 8, choices: { winner: shared } },
    ]);
    await page.clock.pauseAt(Date.now() + 500);

    await speak(page);
    const batch = page.getByRole("region", { name: "2 matches" });
    await expect(batch.getByRole("group", { name: /^Which / })).toHaveCount(2);
    await batch.getByRole("group", { name: /^Which / }).first().getByRole("button", { name: him.name }).click();
    await expect(batch.getByRole("group", { name: /^Which / })).toHaveCount(0);
    await expect(batch.getByRole("listitem").nth(0)).toContainText(`${a.name}11–4${him.name}`);
    await expect(batch.getByRole("listitem").nth(1)).toContainText(`${him.name}11–8${a.name}`);
    await expect(batch).toContainText("Saving in 6 s");
  });
});
