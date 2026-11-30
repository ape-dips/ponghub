import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { authHeaders, listPlayers } from "./support/api";

// Serial because adding and renaming write the shared player list, and player
// writes aren't atomic yet (#140): a parallel match recording could overwrite
// them. Every player these tests create is removed again afterwards.

const created: string[] = [];
const uniqueName = (label: string) => {
  const name = `E2E UI ${label} ${Date.now().toString(36)}`;
  created.push(name);
  return name;
};

test.afterEach(async ({ request, token }) => {
  const mine = (await listPlayers(request)).filter((p) => created.includes(p.name) || created.includes(p.name.replace(/ renamed$/, "")));
  for (const player of mine) {
    const matches = (await (await request.get("/backend/matches")).json()) as { id: number; playerIds: number[] }[];
    for (const match of matches.filter((m) => m.playerIds.includes(player.id))) {
      await request.delete(`/backend/matches/${match.id}`, { headers: authHeaders(token) });
    }
    await request.delete(`/backend/players/${player.id}`, { headers: authHeaders(token) });
  }
  created.length = 0;
});

const openPlayers = async (page: Page) => {
  await page.goto("/players", { waitUntil: "networkidle" });
};

const addPlayer = async (page: Page, name: string) => {
  await page.getByLabel("Add a new player").fill(name);
  await page.getByRole("button", { name: "Add player" }).click();
};

const row = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) });

test.describe("players page", () => {
  test("adding a player shows them in the list, stored and ready for matches", async ({ page, request, loggedIn }) => {
    const name = uniqueName("Added");
    await loggedIn();
    await openPlayers(page);
    await expect(row(page, name)).toHaveCount(0);

    await addPlayer(page, name);

    await expect(page.getByText(`Added ${name}`)).toBeVisible();
    await expect(row(page, name)).toHaveCount(1);
    await expect(page.getByLabel("Add a new player")).toHaveValue("");
    const stored = (await listPlayers(request)).filter((p) => p.name === name);
    expect(stored).toHaveLength(1);

    await page.reload({ waitUntil: "networkidle" });
    await expect(row(page, name)).toHaveCount(1);
  });

  test("players are listed alphabetically whatever order they were added in", async ({ page, loggedIn }) => {
    const zed = uniqueName("Zed");
    const alf = uniqueName("Alf");
    await loggedIn();
    await openPlayers(page);

    await addPlayer(page, zed);
    await expect(row(page, zed)).toHaveCount(1);
    await addPlayer(page, alf);
    await expect(row(page, alf)).toHaveCount(1);

    const names = await page.getByRole("listitem").getByRole("link").allTextContents();
    expect(names.indexOf(alf)).toBeGreaterThanOrEqual(0);
    expect(names.indexOf(alf)).toBeLessThan(names.indexOf(zed));
  });

  test("a new player's page shows the starting rating and no record", async ({ page, request, rivalry, loggedIn }) => {
    const name = uniqueName("Fresh");
    await loggedIn();
    await openPlayers(page);
    await addPlayer(page, name);
    await expect(row(page, name)).toHaveCount(1);
    const [stored] = (await listPlayers(request)).filter((p) => p.name === name);

    await page.getByRole("link", { name, exact: true }).click();

    await expect(page).toHaveURL(`/players/insights?player=${stored.id}`);
    await expect(page.getByText("Current ELO", { exact: true }).locator("xpath=..")).toContainText(rivalry.elo("dee"));
    await expect(page.getByText("Win rate", { exact: true }).locator("xpath=..")).toContainText("No matches in past 7 days.");
  });

  test("a player who has won a match shows that record on their page", async ({ page, request, players, record, loggedIn }) => {
    const name = uniqueName("Winner");
    await loggedIn();
    await openPlayers(page);
    await addPlayer(page, name);
    await expect(row(page, name)).toHaveCount(1);
    const [stored] = (await listPlayers(request)).filter((p) => p.name === name);
    await record(stored, players[0], [11, 4]);

    await page.goto(`/players/insights?player=${stored.id}`, { waitUntil: "networkidle" });

    await expect(page.getByText("Win rate", { exact: true }).locator("xpath=..")).toContainText("100.0%");
    await expect(page.getByText("Win rate", { exact: true }).locator("xpath=..")).toContainText("Last 7d: 1-0");
    await expect(page.getByText("Longest streak", { exact: true }).locator("xpath=..")).toContainText("Single win");
  });

  test("an empty name is rejected without calling the server", async ({ page, loggedIn }) => {
    await loggedIn();
    await openPlayers(page);
    const posts: string[] = [];
    page.on("request", (r) => r.method() === "POST" && posts.push(r.url()));

    await addPlayer(page, "   ");

    await expect(page.getByText("Enter a name before adding")).toBeVisible();
    expect(posts).toEqual([]);
  });

  test("a name over 100 characters is rejected and not added", async ({ page, loggedIn }) => {
    const name = uniqueName("Long").padEnd(101, "x");
    await loggedIn();
    await openPlayers(page);

    await addPlayer(page, name);

    await expect(page.getByText("Could not add player")).toBeVisible();
    await expect(page.getByText("Player name must be 100 characters or less")).toBeVisible();
    await expect(row(page, name)).toHaveCount(0);
  });

  test("KNOWN BUG: #195 the error toast shows the message, not the raw JSON body", async ({ page, loggedIn }) => {
    test.fail();
    await loggedIn();
    await openPlayers(page);

    await addPlayer(page, uniqueName("Long").padEnd(101, "x"));

    await expect(page.getByText("Player name must be 100 characters or less", { exact: true })).toBeVisible();
  });

  test("a name that is already taken is rejected, ignoring case", async ({ page, players, loggedIn }) => {
    await loggedIn();
    await openPlayers(page);
    const before = await page.getByRole("listitem").count();

    await addPlayer(page, players[0].name.toUpperCase());

    await expect(page.getByText("Could not add player")).toBeVisible();
    await expect(page.getByText("A player with that name already exists")).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveCount(before);
  });

  test("renaming a player updates the list and is stored", async ({ page, request, loggedIn }) => {
    const name = uniqueName("Before");
    const renamed = `${name} renamed`;
    await loggedIn();
    await openPlayers(page);
    await addPlayer(page, name);
    await expect(row(page, name)).toHaveCount(1);

    await page.getByRole("button", { name: `Edit ${name}` }).click();
    await page.locator("li input").fill(renamed);
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText(`Renamed to ${renamed}`)).toBeVisible();
    await expect(row(page, renamed)).toHaveCount(1);
    await expect(row(page, name)).toHaveCount(0);
    const names = (await listPlayers(request)).map((p) => p.name);
    expect(names).toContain(renamed);
    expect(names).not.toContain(name);
  });

  test("renaming to an empty name is rejected and cancelling keeps the old name", async ({ page, loggedIn }) => {
    const name = uniqueName("Keep");
    await loggedIn();
    await openPlayers(page);
    await addPlayer(page, name);
    await expect(row(page, name)).toHaveCount(1);

    await page.getByRole("button", { name: `Edit ${name}` }).click();
    await page.locator("li input").fill("  ");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Name cannot be empty")).toBeVisible();

    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(row(page, name)).toHaveCount(1);
    await expect(page.locator("li input")).toHaveCount(0);
  });

  test("renaming onto another player's name is rejected", async ({ page, players, loggedIn }) => {
    const name = uniqueName("Clash");
    await loggedIn();
    await openPlayers(page);
    await addPlayer(page, name);
    await expect(row(page, name)).toHaveCount(1);

    await page.getByRole("button", { name: `Edit ${name}` }).click();
    await page.locator("li input").fill(players[0].name);
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("Could not update player")).toBeVisible();
    await expect(page.getByText("A player with that name already exists")).toBeVisible();
    await expect(page.locator("li input")).toHaveValue(players[0].name); // still editing

    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(row(page, name)).toHaveCount(1);
  });

  test("a player can be deleted until they have recorded matches", async ({ page, players, record, loggedIn }) => {
    const name = uniqueName("Delete");
    await record(players[0], players[1]);
    await loggedIn();
    await openPlayers(page);
    await addPlayer(page, name);
    await expect(row(page, name)).toHaveCount(1);

    // Delete lives in the edit state, so a row shows one action.
    await expect(page.getByRole("button", { name: `Delete ${name}` })).toHaveCount(0);
    await page.getByRole("button", { name: `Edit ${name}` }).click();
    await page.getByRole("button", { name: `Delete ${name}` }).click();
    await expect(page.getByText(`Removed ${name}`)).toBeVisible();
    await expect(row(page, name)).toHaveCount(0);

    await page.getByRole("button", { name: `Edit ${players[0].name}` }).click();
    await page.getByRole("button", { name: `Delete ${players[0].name}` }).click();
    await expect(page.getByText("Could not delete player")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(row(page, players[0].name)).toHaveCount(1);
  });

  test("adding a player while signed out asks to sign in", async ({ page }) => {
    const name = uniqueName("Anonymous");
    await openPlayers(page);

    await addPlayer(page, name);

    await expect(page.getByText("Sign in to manage players")).toBeVisible();
    await expect(row(page, name)).toHaveCount(0);
  });
});
