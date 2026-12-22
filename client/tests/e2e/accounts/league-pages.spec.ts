import type { APIRequestContext, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { authHeaders, login } from "../support/api";
import { makeLeagueAdmin, registerLeague, type TestLeague } from "../support/leagues";
import { testPassword } from "../../fixtures/passwords";

// League pages (#266, #323), with the `accounts` toggle on: /league/<id>/...
// shows that league and nothing else; /league/legacy/... and the old URLs are
// the legacy league. Mirrors tests/integration/leagueRoutes.test.ts for pages.
//
// Serial, with one league and one account for the whole file.

test.describe.configure({ mode: "serial" });

type Player = { id: number; name: string };

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let api: APIRequestContext;
let league: TestLeague;
let leaguePlayers: [Player, Player];
let legacyPlayers: [Player, Player];
let leagueTournament: { id: string; name: string };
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
  league = await registerLeague("pages");
  const id = unique();
  const signedUp = await signUpVerified(
    api,
    { email: `e2e-league-${id}@example.com`, password: PASSWORD, name: `E2E League Admin ${id}`, inviteCode: league.inviteCode },
    baseURL,
  );
  await makeLeagueAdmin(signedUp.id, league.id);
  const inLeague = `/backend/league/${league.id}`;
  leaguePlayers = [
    await post<Player>(`${inLeague}/players`, { name: `E2E League Ada ${id}` }),
    await post<Player>(`${inLeague}/players`, { name: `E2E League Bo ${id}` }),
  ];
  await post(`${inLeague}/matches`, { playerOneId: leaguePlayers[0].id, playerTwoId: leaguePlayers[1].id, winnerId: leaguePlayers[0].id, scores: [11, 6] });
  const more = [
    await post<Player>(`${inLeague}/players`, { name: `E2E League Eli ${id}` }),
    await post<Player>(`${inLeague}/players`, { name: `E2E League Fay ${id}` }),
  ];
  leagueTournament = await post<{ id: string; name: string }>(`${inLeague}/tournaments`, {
    name: `E2E League Cup ${id}`,
    participantIds: [...leaguePlayers, ...more].map((p) => p.id),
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

/** Each page shows the league's players and none of the legacy league's. */
const expectOnlyLeague = async (page: Page) => {
  for (const player of leaguePlayers) await expect(page.getByText(player.name).first()).toBeVisible();
  for (const player of legacyPlayers) await expect(page.getByText(player.name)).toHaveCount(0);
};

test.describe("league pages", () => {
  test("a league's Leaderboard, History, Players and Hall of Fame show only its own data", async ({ page }) => {
    await page.goto(`/league/${league.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
    await expectOnlyLeague(page);

    await page.goto(`/league/${league.id}/history`);
    await expect(page.getByRole("heading", { level: 1, name: "Match History" })).toBeVisible();
    await expectOnlyLeague(page);

    await page.goto(`/league/${league.id}/players`);
    await expect(page.getByRole("heading", { level: 1, name: "Players" })).toBeVisible();
    await expectOnlyLeague(page);

    await page.goto(`/league/${league.id}/stats`);
    await expect(page.getByRole("heading", { level: 1, name: "Hall of Fame" })).toBeVisible();
    await expect(page.getByText(leaguePlayers[0].name).first()).toBeVisible();
    for (const player of legacyPlayers) await expect(page.getByText(player.name)).toHaveCount(0);
  });

  test("each page names its league near the heading and in the tab title", async ({ page }) => {
    const pages = [
      { path: "", heading: "Leaderboard", title: "Leaderboard" },
      { path: "/history", heading: "Match History", title: "Match History" },
      { path: "/players", heading: "Players", title: "Players" },
      { path: "/tournament", heading: "Tournaments", title: "Tournaments" },
      { path: "/stats", heading: "Hall of Fame", title: "Hall of Fame" },
      { path: "/match", heading: "Record Match", title: "Record Match" },
      { path: "/players/compare", heading: "Compare Players", title: "Compare Players" },
      { path: "/players/insights", heading: "Player Insights", title: "Player Insights" },
      { path: "/matchup", heading: "Head-to-Head", title: "Head-to-Head" },
      { path: `/matchup?a=${leaguePlayers[0].id}&b=${leaguePlayers[1].id}`, heading: "Head-to-Head", title: `${leaguePlayers[0].name} vs ${leaguePlayers[1].name}` },
      { path: `/players/insights?player=${leaguePlayers[0].id}`, heading: "Player Insights", title: leaguePlayers[0].name },
      { path: `/tournament/${leagueTournament.id}`, heading: leagueTournament.name, title: leagueTournament.name },
    ];
    for (const { path, heading, title } of pages) {
      await page.goto(`/league/${league.id}${path}`);
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expect(page.getByTestId("league-name")).toHaveText(league.name);
      await expect(page).toHaveTitle(`${league.name} ${title} | PongHub`);
    }
    // The old URLs have no league in them: nothing new on the page or in the title.
    await page.goto("/players");
    await expect(page.getByTestId("league-name")).toHaveCount(0);
    await expect(page).toHaveTitle("Players | PongHub");
  });

  test("a page that isn't found has the 404 page's title, not the title of the page it wasn't", async ({ page }) => {
    // Next.js resolves a page's metadata before the layout or page throws notFound() (#449).
    const missing = [
      `/league/no-such-league-${unique()}`,
      `/league/no-such-league-${unique()}/players`,
      `/league/no-such-league-${unique()}/matchup`,
      `/league/no-such-league-${unique()}/settings/members`,
      `/league/no-such-league-${unique()}/match/voice`,
      `/league/no-such-league-${unique()}/tournament/zzz`,
      `/league/${league.id}/tournament/zzz`,
      `/league/${league.id}/tournament/zzz/display`,
      "/tournament/zzz",
    ];
    for (const path of missing) {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.status(), path).toBe(404);
      await expect(page, path).toHaveTitle("Page Not Found | PongHub");
      await expect(page.getByRole("heading", { level: 1, name: "Could not find this page" }), path).toBeVisible();
    }
  });

  test("the head-to-head and insights pages read the league's players", async ({ page }) => {
    const [ada, bo] = leaguePlayers;
    await page.goto(`/league/${league.id}/matchup?a=${ada.id}&b=${bo.id}`);
    await expect(page).toHaveTitle(`${league.name} ${ada.name} vs ${bo.name} | PongHub`);
    await expectOnlyLeague(page);

    await page.goto(`/league/${league.id}/players/insights?player=${ada.id}`);
    await expect(page).toHaveTitle(`${league.name} ${ada.name} | PongHub`);
  });

  test("a league's tournaments list, page and TV display are its own", async ({ page }) => {
    const base = `/league/${league.id}`;
    await page.goto(`${base}/tournament`);
    await page.getByRole("link", { name: leagueTournament.name }).click();
    await expect(page).toHaveURL(`${base}/tournament/${leagueTournament.id}`);
    await expect(page.getByRole("heading", { level: 1, name: leagueTournament.name })).toBeVisible();

    await page.getByRole("link", { name: "Show on a TV" }).click();
    await expect(page).toHaveURL(`${base}/tournament/${leagueTournament.id}/display`);
    // Full screen inside a league too: no site header.
    await expect(page.getByRole("banner")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(`${base}/tournament/${leagueTournament.id}`);

    // The legacy league has no such tournament.
    await page.goto("/tournament");
    await expect(page.getByRole("link", { name: leagueTournament.name })).toHaveCount(0);
  });

  test("the legacy league's pages never show another league's data, and /league/legacy is the legacy league", async ({ page }) => {
    // With accounts on, / is every league together (#333, combined-leaderboard.spec.ts); the legacy league's Leaderboard is /league/legacy.
    await page.goto("/league/legacy");
    await expect(page.getByText(legacyPlayers[0].name).first()).toBeVisible();
    for (const player of leaguePlayers) await expect(page.getByText(player.name)).toHaveCount(0);

    await page.goto("/players");
    await expect(page.getByRole("heading", { level: 1, name: "Players" })).toBeVisible();
    await expect(page.getByText(legacyPlayers[0].name)).toBeVisible();
    for (const player of leaguePlayers) await expect(page.getByText(player.name)).toHaveCount(0);

    await page.goto("/league/legacy/players");
    await expect(page.getByRole("heading", { level: 1, name: "Players" })).toBeVisible();
    await expect(page.getByText(legacyPlayers[0].name)).toBeVisible();
    for (const player of leaguePlayers) await expect(page.getByText(player.name)).toHaveCount(0);
    expect(names(await getJson<Player[]>("/backend/league/legacy/players"))).toEqual(names(await getJson<Player[]>("/backend/players")));
  });

  test("an unknown league id is a 404 page", async ({ page }) => {
    const response = await page.goto(`/league/no-such-league-${unique()}/players`);
    expect(response?.status()).toBe(404);
    for (const player of [...leaguePlayers, ...legacyPlayers]) await expect(page.getByText(player.name)).toHaveCount(0);
  });

  test("links stay inside the league", async ({ page }) => {
    const base = `/league/${league.id}`;
    await page.goto(`${base}/players`);
    const banner = page.getByRole("banner");

    await banner.getByRole("link", { name: "History" }).click();
    await expect(page).toHaveURL(`${base}/history`);
    await expect(banner.getByRole("link", { name: "History" })).toHaveAttribute("aria-current", "page");

    await banner.getByRole("link", { name: "Record match" }).click();
    await expect(page).toHaveURL(`${base}/match`);
    // Voice recording works inside a league too (#301): the link stays in it.
    await expect(page.getByRole("link", { name: "Record by voice" })).toHaveAttribute("href", `${base}/match/voice`);

    await banner.getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("menuitem", { name: "Record by Voice" })).toHaveAttribute("href", `${base}/match/voice`);
    await page.getByRole("menuitem", { name: "Players" }).click();
    await expect(page).toHaveURL(`${base}/players`);

    await page.getByRole("link", { name: leaguePlayers[0].name, exact: true }).click();
    await expect(page).toHaveURL(`${base}/players/insights?player=${leaguePlayers[0].id}`);

    await banner.getByRole("link", { name: "PongHub home" }).click();
    await expect(page).toHaveURL(base);
  });

  test("recording by voice is there, and leads back into the league", async ({ page }) => {
    const base = `/league/${league.id}`;
    const response = await page.goto(`${base}/match/voice`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Record by Voice" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Record Match" })).toHaveAttribute("href", `${base}/match`);
  });

  test("the access code doesn't write from a league's pages: they ask for an account and send nothing", async ({ page, loggedIn }) => {
    // Signed in with the shared code, which is an admin only in the legacy league
    // (the API refuses it in other leagues). The gate asks for an account instead (#267).
    const before = names(await getJson<Player[]>(`/backend/league/${league.id}/players`));
    const writes: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET") writes.push(new URL(r.url()).pathname);
    });
    await loggedIn();
    await page.goto(`/league/${league.id}/players`, { waitUntil: "networkidle" });
    const name = `E2E League Write ${unique()}`;
    await page.getByLabel("Add a new player").fill(name);
    await page.getByRole("button", { name: "Add player" }).click();

    const dialog = page.getByRole("dialog", { name: "Sign in" });
    await expect(dialog.getByLabel("Email")).toBeVisible();
    await expect(dialog.getByRole("tab", { name: "Access code" })).toHaveCount(0);
    expect(writes.filter((path) => path.endsWith("/players"))).toEqual([]);
    expect(names(await getJson<Player[]>(`/backend/league/${league.id}/players`))).toEqual(before);
    expect((await getJson<Player[]>("/backend/players")).map((p) => p.name)).not.toContain(name);
  });
});
