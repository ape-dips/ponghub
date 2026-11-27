import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { AUTH_STORAGE_KEY, type ApiPlayer } from "./support/api";
import { filterBy, historyRows } from "./support/history-page";
import { listStoredMatches } from "./support/matches";
import { expectToast, watchToasts } from "./support/toasts";

// Auth gating on writes that need a real stored match (edit, delete on /history).
// Serial for the same reason as history-manage.serial.spec.ts: #140. Rename to
// a plain *.spec.ts once that is fixed. Login/logout UI itself: auth-ui.spec.ts.

const dialog = (page: Page) => page.getByRole("dialog", { name: "Enter access code" });
const isStored = async (page: Page, id: number) => (await listStoredMatches(page.request)).some((m) => m.id === id);

const openPair = async (page: Page, a: ApiPlayer, b: ApiPlayer) => {
  await page.goto("/history");
  await filterBy(page, "Filter player", a);
  await filterBy(page, "And opponent", b);
  return historyRows(page);
};

test.beforeEach(({ page }) => watchToasts(page));

test.describe("history writes need a session", () => {
  test("deleting while logged out asks for sign-in and keeps the match", async ({ page, players, record }) => {
    const [a, b] = players;
    const match = await record(a, b, [15, 13]);
    const rows = await openPair(page, a, b);
    let confirmed = false;
    page.on("dialog", (d) => {
      confirmed = true;
      void d.dismiss();
    });
    const deletes: string[] = [];
    page.on("request", (r) => r.method() === "DELETE" && deletes.push(r.url()));

    await rows.first().getByRole("button", { name: `Delete match ${a.name} vs ${b.name}` }).click();

    await expectToast(page, "Sign in to manage match history");
    await expect(dialog(page)).toBeVisible();
    expect(confirmed).toBe(false);
    expect(deletes).toEqual([]);
    expect(await isStored(page, match.id)).toBe(true);
    await expect(rows.first()).toContainText(`${a.name} 15-13 ${b.name}`);
  });

  test("saving an edit while logged out asks for sign-in and keeps the scores", async ({ page, players, record }) => {
    const [a, b] = players;
    const match = await record(a, b, [15, 13]);
    const rows = await openPair(page, a, b);

    await rows.first().getByRole("button", { name: `Edit match ${a.name} vs ${b.name}` }).click();
    await page.getByLabel("Player Two points").fill("5");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(dialog(page)).toBeVisible();
    expect((await listStoredMatches(page.request)).find((m) => m.id === match.id)?.scores).toEqual([15, 13]);
  });

  test("signing in through the dialog unlocks deleting, end to end", async ({ page, players, record }) => {
    const [a, b] = players;
    const match = await record(a, b, [16, 14]);
    const rows = await openPair(page, a, b);
    const deleteButton = rows.first().getByRole("button", { name: `Delete match ${a.name} vs ${b.name}` });

    await deleteButton.click();
    await dialog(page).getByLabel("Access code").fill(process.env.PONGHUB_SHARED_SECRET!);
    await dialog(page).getByRole("button", { name: "Sign in" }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(await isStored(page, match.id)).toBe(true);

    page.once("dialog", (d) => void d.accept());
    await deleteButton.click();

    await expectToast(page, "Match removed");
    await expect(rows.filter({ hasText: `${a.name} 16-14 ${b.name}` })).toHaveCount(0);
    expect(await isStored(page, match.id)).toBe(false);
  });

  test("a session the server rejects cannot delete and is asked to sign in again", async ({ page, players, record }) => {
    const [a, b] = players;
    const match = await record(a, b, [17, 15]);
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const forged = `${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.not-a-real-signature`;
    await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [AUTH_STORAGE_KEY, forged] as [
      string,
      string,
    ]);
    const rows = await openPair(page, a, b);

    page.once("dialog", (d) => void d.accept());
    const rejected = page.waitForResponse((r) => r.request().method() === "DELETE");
    await rows.first().getByRole("button", { name: `Delete match ${a.name} vs ${b.name}` }).click();

    expect((await rejected).status()).toBe(401);
    await expect(dialog(page)).toBeVisible();
    await expect(rows.first()).toContainText(`${a.name} 17-15 ${b.name}`);
    expect(await isStored(page, match.id)).toBe(true);
  });
});
