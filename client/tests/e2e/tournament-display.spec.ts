import { test, expect } from "./support/fixtures";
import { authHeaders } from "./support/api";
import { expectNoA11yViolations } from "./support/axe";
import { createTournament, deleteTournament } from "./support/tournament";
import { POLL_MS } from "@/components/tournament/display/useLiveTournament";

// The tournament on a TV (/tournament/<id>/display), in Norwegian: no site header or nav,
// and it follows results recorded elsewhere without a reload. The browser
// clock is installed, so the reload interval runs on demand.

const createdIds: string[] = [];
test.afterEach(async ({ request, token }) => {
  for (const id of createdIds.splice(0)) await deleteTournament(request, token, id);
});

test.use({ viewport: { width: 1920, height: 1080 } });

test("the TV icon opens the display, which shows a new result without a reload", async ({ page, players, request, token }, testInfo) => {
  const four = players.slice(0, 4);
  const tournament = await createTournament(request, token, `E2E Display w${testInfo.parallelIndex} ${Date.now()}`, four);
  createdIds.push(tournament.id);
  const name = (id: number | null) => four.find((p) => p.id === id)!.name;
  const [semi, other] = tournament.matches.filter((m) => m.round === 0);

  await page.clock.install();
  await page.goto(`/tournament/${tournament.id}`);
  await page.getByRole("link", { name: "Show on a TV" }).click();
  await expect(page).toHaveURL(new RegExp(`/tournament/${tournament.id}/display$`));

  await expect(page.getByRole("heading", { level: 1, name: tournament.name })).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expect(page.getByText("4 spillere · Sluttspill", { exact: true })).toBeVisible();
  await expect(page.getByTestId("bracket").getByRole("heading", { level: 3 })).toHaveText(["Semifinale", "Finale"]);

  const upNext = page.getByRole("region", { name: "Neste" }).getByRole("listitem");
  await expect(upNext).toHaveText([
    `${name(semi.playerOneId)}–${name(semi.playerTwoId)}SF`,
    `${name(other.playerOneId)}–${name(other.playerTwoId)}SF`,
  ]);
  await expect(page.getByRole("region", { name: "Siste" })).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Recorded somewhere else, as from a phone at the table: player two wins 11-7.
  const response = await request.put(`/backend/tournaments/${tournament.id}/matches/${semi.id}`, {
    headers: authHeaders(token),
    data: { winnerId: semi.playerTwoId, scores: [[7, 11]], format: "bo1" },
  });
  await expect(response).toBeOK();
  await page.clock.runFor(POLL_MS);

  const latest = page.getByRole("region", { name: "Siste" }).getByRole("listitem");
  await expect(latest).toHaveText([`${name(semi.playerTwoId)}11–7${name(semi.playerOneId)}SF`]);
  await expect(latest.first()).toHaveAttribute("data-fresh", "true");
  await expect(upNext).toHaveText([`${name(other.playerOneId)}–${name(other.playerTwoId)}SF`]);
  await expect(page.locator(`[data-match-id="${semi.id}"]`)).toContainText(`${name(semi.playerTwoId)}11`);

  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`/tournament/${tournament.id}$`));
  await expect(page.getByRole("banner")).toBeVisible();
});
