import type { APIRequestContext, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { authHeaders, login } from "../support/api";
import { makeGroupAdmin, registerGroup, type TestGroup } from "../support/groups";

// League pages per group (#266), with the `accounts` toggle on: /group/<slug>/...
// shows that group's league and nothing else; /group/office/... and the old URLs
// are the legacy league. Mirrors tests/integration/groupRoutes.test.ts for pages.
//
// Serial, with one group and one account for the whole file: each sign-up counts
// against the server's 10 an hour per IP, which account-ui.spec.ts shares.

test.describe.configure({ mode: "serial" });

type Player = { id: number; name: string };

const PASSWORD = "correct-horse-battery";
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let api: APIRequestContext;
let group: TestGroup;
let groupPlayers: [Player, Player];
let legacyPlayers: [Player, Player];
let groupTournament: { id: string; name: string };
const legacyMatchIds: number[] = [];

const post = async <T>(path: string, data: unknown, headers: Record<string, string> = {}): Promise<T> => {
  const response = await api.post(path, { data, headers });
  expect(response.status(), `POST ${path}: ${await response.text()}`).toBe(201);
  return (await response.json()) as T;
};

const getJson = async <T>(path: string): Promise<T> => {
  const response = await api.get(path);
  expect(response.ok(), `GET ${path}`).toBe(true);
  return (await response.json()) as T;
};

const names = (players: Player[]) => players.map((p) => p.name).sort();

test.beforeAll(async ({ playwright }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL!;
  // Origin: the account routes refuse cross-site requests.
  api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } });

  // A second league, run by an account that joined it with its invite code.
  group = await registerGroup("pages");
  const id = unique();
  const signedUp = await post<{ user: { id: string } }>("/backend/auth/signup", {
    email: `e2e-group-${id}@example.com`,
    password: PASSWORD,
    name: `E2E Group Admin ${id}`,
    inviteCode: group.inviteCode,
  });
  await makeGroupAdmin(signedUp.user.id, group.id);
  const inGroup = `/backend/group/${group.slug}`;
  groupPlayers = [
    await post<Player>(`${inGroup}/players`, { name: `E2E Group Ada ${id}` }),
    await post<Player>(`${inGroup}/players`, { name: `E2E Group Bo ${id}` }),
  ];
  await post(`${inGroup}/matches`, { playerOneId: groupPlayers[0].id, playerTwoId: groupPlayers[1].id, winnerId: groupPlayers[0].id, scores: [11, 6] });
  const more = [
    await post<Player>(`${inGroup}/players`, { name: `E2E Group Eli ${id}` }),
    await post<Player>(`${inGroup}/players`, { name: `E2E Group Fay ${id}` }),
  ];
  groupTournament = await post<{ id: string; name: string }>(`${inGroup}/tournaments`, {
    name: `E2E Group Cup ${id}`,
    participantIds: [...groupPlayers, ...more].map((p) => p.id),
  });

  // The legacy league's own players and match, written with the shared code.
  const token = await login(api);
  legacyPlayers = [
    await post<Player>("/backend/players", { name: `E2E Legacy Cy ${id}` }, authHeaders(token)),
    await post<Player>("/backend/players", { name: `E2E Legacy Di ${id}` }, authHeaders(token)),
  ];
  const match = await post<{ id: number }>(
    "/backend/matches",
    { playerOneId: legacyPlayers[0].id, playerTwoId: legacyPlayers[1].id, winnerId: legacyPlayers[0].id, scores: [11, 9] },
    authHeaders(token),
  );
  legacyMatchIds.push(match.id);
});

test.afterAll(async ({ playwright }, testInfo) => {
  // The legacy league is shared with other specs: take its test data out again.
  const baseURL = testInfo.project.use.baseURL!;
  const cleanup = await playwright.request.newContext({ baseURL });
  const token = await login(cleanup);
  for (const id of legacyMatchIds) await cleanup.delete(`/backend/matches/${id}`, { headers: authHeaders(token) });
  for (const player of legacyPlayers ?? []) await cleanup.delete(`/backend/players/${player.id}`, { headers: authHeaders(token) });
  await cleanup.dispose();
  await api?.dispose();
});

/** Each page shows the group's players and none of the legacy league's. */
const expectOnlyGroup = async (page: Page) => {
  for (const player of groupPlayers) await expect(page.getByText(player.name).first()).toBeVisible();
  for (const player of legacyPlayers) await expect(page.getByText(player.name)).toHaveCount(0);
};

test.describe("group pages", () => {
  test("a group's Leaderboard, History, Players and Hall of Fame show only its own league", async ({ page }) => {
    await page.goto(`/group/${group.slug}`);
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
    await expectOnlyGroup(page);

    await page.goto(`/group/${group.slug}/history`);
    await expect(page.getByRole("heading", { level: 1, name: "Match History" })).toBeVisible();
    await expectOnlyGroup(page);

    await page.goto(`/group/${group.slug}/players`);
    await expect(page.getByRole("heading", { level: 1, name: "Players" })).toBeVisible();
    await expectOnlyGroup(page);

    await page.goto(`/group/${group.slug}/stats`);
    await expect(page.getByRole("heading", { level: 1, name: "Hall of Fame" })).toBeVisible();
    await expect(page.getByText(groupPlayers[0].name).first()).toBeVisible();
    for (const player of legacyPlayers) await expect(page.getByText(player.name)).toHaveCount(0);
  });

  test("the head-to-head and insights pages read the group's players", async ({ page }) => {
    const [ada, bo] = groupPlayers;
    await page.goto(`/group/${group.slug}/matchup?a=${ada.id}&b=${bo.id}`);
    await expect(page).toHaveTitle(`${ada.name} vs ${bo.name} | PongHub`);
    await expectOnlyGroup(page);

    await page.goto(`/group/${group.slug}/players/insights?player=${ada.id}`);
    await expect(page).toHaveTitle(`${ada.name} | PongHub`);
  });

  test("a group's tournaments list, page and TV display are its own", async ({ page }) => {
    const base = `/group/${group.slug}`;
    await page.goto(`${base}/tournament`);
    await page.getByRole("link", { name: groupTournament.name }).click();
    await expect(page).toHaveURL(`${base}/tournament/${groupTournament.id}`);
    await expect(page.getByRole("heading", { level: 1, name: groupTournament.name })).toBeVisible();

    await page.getByRole("link", { name: "Show on a TV" }).click();
    await expect(page).toHaveURL(`${base}/tournament/${groupTournament.id}/display`);
    // Full screen inside a group too: no site header.
    await expect(page.getByRole("banner")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(`${base}/tournament/${groupTournament.id}`);

    // The legacy league has no such tournament.
    await page.goto("/tournament");
    await expect(page.getByRole("link", { name: groupTournament.name })).toHaveCount(0);
  });

  test("the legacy league's pages never show the group's data, and /group/office is the legacy league", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(legacyPlayers[0].name).first()).toBeVisible();
    for (const player of groupPlayers) await expect(page.getByText(player.name)).toHaveCount(0);

    await page.goto("/group/office/players");
    await expect(page.getByRole("heading", { level: 1, name: "Players" })).toBeVisible();
    await expect(page.getByText(legacyPlayers[0].name)).toBeVisible();
    for (const player of groupPlayers) await expect(page.getByText(player.name)).toHaveCount(0);
    expect(names(await getJson<Player[]>("/backend/group/office/players"))).toEqual(names(await getJson<Player[]>("/backend/players")));
  });

  test("an unknown group is a 404 page", async ({ page }) => {
    const response = await page.goto(`/group/no-such-group-${unique()}/players`);
    expect(response?.status()).toBe(404);
    for (const player of [...groupPlayers, ...legacyPlayers]) await expect(page.getByText(player.name)).toHaveCount(0);
  });

  test("links stay inside the group", async ({ page }) => {
    const base = `/group/${group.slug}`;
    await page.goto(`${base}/players`);
    const banner = page.getByRole("banner");

    await banner.getByRole("link", { name: "History" }).click();
    await expect(page).toHaveURL(`${base}/history`);
    await expect(banner.getByRole("link", { name: "History" })).toHaveAttribute("aria-current", "page");

    await banner.getByRole("link", { name: "Record match" }).click();
    await expect(page).toHaveURL(`${base}/match`);
    // Voice recording has no group-scoped API yet: not offered inside a group.
    await expect(page.getByRole("link", { name: "Record by voice" })).toHaveCount(0);

    await banner.getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("menuitem", { name: "Record by Voice" })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Players" }).click();
    await expect(page).toHaveURL(`${base}/players`);

    await page.getByRole("link", { name: groupPlayers[0].name, exact: true }).click();
    await expect(page).toHaveURL(`${base}/players/insights?player=${groupPlayers[0].id}`);

    await banner.getByRole("link", { name: "PongHub home" }).click();
    await expect(page).toHaveURL(base);
  });

  test("the access code doesn't write from a group's pages: they ask for an account and send nothing", async ({ page, loggedIn }) => {
    // Signed in with the shared code, which is an admin only in the legacy league
    // (the API refuses it in the group). The gate asks for an account instead (#267).
    const before = names(await getJson<Player[]>(`/backend/group/${group.slug}/players`));
    const writes: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET") writes.push(new URL(r.url()).pathname);
    });
    await loggedIn();
    await page.goto(`/group/${group.slug}/players`, { waitUntil: "networkidle" });
    const name = `E2E Group Write ${unique()}`;
    await page.getByLabel("Add a new player").fill(name);
    await page.getByRole("button", { name: "Add player" }).click();

    const dialog = page.getByRole("dialog", { name: "Sign in" });
    await expect(dialog.getByLabel("Email")).toBeVisible();
    await expect(dialog.getByRole("tab", { name: "Access code" })).toHaveCount(0);
    expect(writes.filter((path) => path.endsWith("/players"))).toEqual([]);
    expect(names(await getJson<Player[]>(`/backend/group/${group.slug}/players`))).toEqual(before);
    expect((await getJson<Player[]>("/backend/players")).map((p) => p.name)).not.toContain(name);
  });
});
