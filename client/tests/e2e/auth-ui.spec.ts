import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { AUTH_STORAGE_KEY } from "./support/api";
import { expectToast, watchToasts } from "./support/toasts";

// Login/logout UI and the write controls' behaviour while logged out. Nothing
// here stores data: every write is refused before or by the server. Tests that
// need real matches to delete or edit are in auth-writes.serial.spec.ts.

const secret = () => process.env.PONGHUB_SHARED_SECRET!;

const header = (page: Page) => page.getByRole("banner");
const dialog = (page: Page) => page.getByRole("dialog", { name: "Enter access code" });
const storedToken = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), AUTH_STORAGE_KEY);

/** A token the client accepts (unexpired) but the server rejects (bad signature). */
const forgedToken = (expiresInSeconds: number) => {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds })).toString("base64url");
  return `${payload}.not-a-real-signature`;
};

const writeRequests = (page: Page) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && r.url().includes("/backend/") && !r.url().includes("/auth/")) {
      seen.push(`${r.method()} ${new URL(r.url()).pathname}`);
    }
  });
  return seen;
};

test.beforeEach(({ page }) => watchToasts(page));

test.describe("login and logout", () => {
  test("a visitor sees Sign in, not Sign out", async ({ page }) => {
    await page.goto("/");
    await expect(header(page).getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(header(page).getByRole("button", { name: "Sign out" })).toHaveCount(0);
  });

  test("a wrong code is rejected with an error and keeps the visitor signed out", async ({ page }) => {
    await page.goto("/");
    await header(page).getByRole("button", { name: "Sign in" }).click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByLabel("Access code").fill("definitely-wrong");
    await dialog(page).getByRole("button", { name: "Sign in" }).click();

    // Shown under the field, not as a toast: the open dialog hides toasts from screen readers (#298).
    await expect(dialog(page).getByRole("alert")).toHaveText("Invalid code");
    await expect(dialog(page)).toBeVisible();
    expect(await storedToken(page)).toBeNull();
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(header(page).getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  test("with the accounts toggle off (production) the dialog offers only the access code", async ({ page }) => {
    await page.goto("/");
    await header(page).getByRole("button", { name: "Sign in" }).click();
    await expect(dialog(page).getByLabel("Access code")).toBeVisible();
    await expect(dialog(page).getByRole("tab")).toHaveCount(0);
    await expect(dialog(page).getByLabel("Email")).toHaveCount(0);
    await expect(dialog(page).getByRole("button", { name: "Create account" })).toHaveCount(0);
  });

  test("an empty code asks for the access code", async ({ page }) => {
    await page.goto("/");
    await header(page).getByRole("button", { name: "Sign in" }).click();
    await dialog(page).getByRole("button", { name: "Sign in" }).click();

    await expect(dialog(page).getByRole("alert")).toHaveText("Enter the access code");
    expect(await storedToken(page)).toBeNull();
  });

  test("the right code signs in, survives a reload, and Sign out ends the session", async ({ page }) => {
    await page.goto("/");
    await header(page).getByRole("button", { name: "Sign in" }).click();
    await dialog(page).getByLabel("Access code").fill(secret());
    await dialog(page).getByRole("button", { name: "Sign in" }).click();

    await expectToast(page, "Signed in");
    await expect(dialog(page)).toHaveCount(0);
    await expect(header(page).getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(await storedToken(page)).toMatch(/^[\w-]+\.[\w-]+$/);

    await page.reload();
    await expect(header(page).getByRole("button", { name: "Sign out" })).toBeVisible();

    await header(page).getByRole("button", { name: "Sign out" }).click();
    await expectToast(page, "Signed out");
    await expect(header(page).getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(await storedToken(page)).toBeNull();
    await page.reload();
    await expect(header(page).getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  test("an expired session shows Sign in again and drops the stored token", async ({ page }) => {
    await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
      AUTH_STORAGE_KEY,
      forgedToken(-60),
    ] as [string, string]);
    await page.goto("/");

    await expect(header(page).getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(await storedToken(page)).toBeNull();
  });
});

test.describe("writes while logged out", () => {
  test("adding a player asks for sign-in and sends nothing", async ({ page }) => {
    const writes = writeRequests(page);
    await page.goto("/players");
    await page.getByPlaceholder("Player name").fill("E2E Gate Probe");
    await page.getByRole("button", { name: "Add player" }).click();

    await expectToast(page, "Sign in to manage players");
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("E2E Gate Probe", { exact: true })).toHaveCount(0);
    expect(writes).toEqual([]);
  });

  test("submitting the match form asks for sign-in and sends nothing", async ({ page, players }) => {
    const writes = writeRequests(page);
    await page.goto("/match?p1=" + players[0].id + "&p2=" + players[1].id, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Record result" }).click();

    await expectToast(page, "Sign in to record matches");
    await expect(dialog(page)).toBeVisible();
    expect(writes).toEqual([]);
  });

  test("a session the server rejects is signed out and prompts for sign-in", async ({ page }) => {
    await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [
      AUTH_STORAGE_KEY,
      forgedToken(3600),
    ] as [string, string]);
    await page.goto("/players");
    await expect(header(page).getByRole("button", { name: "Sign out" })).toBeVisible();

    await page.getByPlaceholder("Player name").fill("E2E Forged Probe");
    const rejected = page.waitForResponse((r) => r.url().endsWith("/backend/players") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Add player" }).click();
    expect((await rejected).status()).toBe(401);

    await expect(dialog(page)).toBeVisible();
    expect(await storedToken(page)).toBeNull();
    await expect(page.getByText("E2E Forged Probe", { exact: true })).toHaveCount(0);
  });
});
