import { expect, type Page } from "@playwright/test";

/**
 * Checks that a streamed page left no second copy of itself behind (#386).
 * React streams a Suspense boundary's content into a hidden `<div id="S:…">`
 * and moves it into place when it reveals the boundary. If the client renders
 * the boundary itself first, that hidden copy stays under <body> with every id
 * on the page a second time. Call it once the page's own content is visible:
 * a revealed boundary removes its segment in the same step that shows it.
 */
export async function expectNoLeftoverStreamedCopy(page: Page) {
  const dom = await page.evaluate(() => {
    const leftovers = [...document.querySelectorAll('div[hidden][id^="S:"]')]
      .filter((segment) => segment.childNodes.length > 0)
      .map((segment) => segment.id);
    const counts = new Map<string, number>();
    for (const element of document.querySelectorAll("[id]")) {
      counts.set(element.id, (counts.get(element.id) ?? 0) + 1);
    }
    const duplicateIds = [...counts].filter(([, count]) => count > 1).map(([id]) => id);
    return { leftovers, duplicateIds };
  });
  expect(dom).toEqual({ leftovers: [], duplicateIds: [] });
}
