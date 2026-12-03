import { expect, type Page } from "@playwright/test";

/**
 * Waits until the page responds to clicks. Server-rendered buttons (dialog
 * triggers, "Record a match") do nothing until React has hydrated them, and a
 * lost click only shows up as a timeout much later. The header's Sign in/Sign
 * out button stays invisible until the client has mounted and knows the
 * sign-in state (AuthControls), and the root hydrates in one pass, so once it
 * shows, the whole page responds.
 */
export const waitForHydration = (page: Page) =>
  expect(page.getByRole("banner").getByRole("button", { name: /^Sign (in|out)$/ })).toBeVisible();
