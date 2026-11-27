import { expect, type Page } from "@playwright/test";

// Toasts disappear after 2-4 seconds. Polling for one can miss it when the
// browser or machine stalls, so record every toast the moment it appears and
// assert on the record instead. Call watchToasts(page) before page.goto().

declare global {
  interface Window {
    __toasts?: Set<string>;
  }
}

export const watchToasts = (page: Page) =>
  page.addInitScript(() => {
    const seen = (window.__toasts = new Set<string>());
    const scan = () => document.querySelectorAll("[data-sonner-toast]").forEach((el) => seen.add(el.textContent ?? ""));
    new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true });
  });

/** Passes once some toast contained all the given texts (title and description together). */
export const expectToast = async (page: Page, ...texts: string[]) => {
  await expect
    .poll(
      async () => {
        const seen = await page.evaluate(() => [...(window.__toasts ?? [])]);
        return seen.some((toast) => texts.every((text) => toast.includes(text)));
      },
      { message: `no toast with: ${texts.join(" + ")}` },
    )
    .toBe(true);
};
