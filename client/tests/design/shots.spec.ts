// Design shots: screenshots plus measurements (inspect.ts) of every page and
// open state, per viewport × theme × dataset, for the designer to look at.
// Nothing here fails on looks; `pnpm design:shots` (scripts/design-shots.mjs)
// runs it and tests/design/write-index.ts writes summary.md and index.html.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { selectedDatasets, type Dataset } from "./apps";
import { appUrl, openStable, pages, STATES, test } from "./fixtures";
import { inspectPage } from "./inspect";
import { shotsDir } from "./output";

const pick = (value: string | undefined) => (value && value !== "all" ? new Set(value.split(",")) : null);
const routeFilter = pick(process.env.DESIGN_ROUTES);
const stateFilter = process.env.DESIGN_STATES === "none" ? new Set<string>() : pick(process.env.DESIGN_STATES);
/** Screens of a long page to keep: enough to judge the layout, not the 300th history row. */
const MAX_TILES = Number(process.env.DESIGN_MAX_TILES) || 3;

async function capture(page: Page, testInfo: TestInfo, meta: { dataset: Dataset; name: string; touch: boolean; tiled: boolean }) {
  const dir = path.join(shotsDir(), meta.dataset, meta.name);
  mkdirSync(dir, { recursive: true });
  const base = testInfo.project.name;
  const { height } = page.viewportSize()!;
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const tiles = meta.tiled ? Math.min(Math.ceil(pageHeight / height), MAX_TILES) : 1;
  const files: string[] = [];
  for (let k = 0; k < tiles; k++) {
    const file = `${base}${k ? `-${k + 1}` : ""}.png`;
    // Scroll and shoot the viewport: what a user sees, sticky header included.
    // fullPage + clip renders the whole page per tile, minutes for 360 history rows.
    if (meta.tiled) await page.evaluate((y) => window.scrollTo(0, y), k * height);
    await page.screenshot({ path: path.join(dir, file), animations: "disabled", caret: "hide" });
    files.push(file);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  const inspection = await page.evaluate(inspectPage, { touch: meta.touch });
  const record = { dataset: meta.dataset, page: meta.name, project: base, url: page.url(), files, tilesOmitted: Math.ceil(pageHeight / height) - tiles, ...inspection };
  writeFileSync(path.join(dir, `${base}.json`), JSON.stringify(record, null, 2));
}

for (const dataset of selectedDatasets()) {
  test.describe(dataset, () => {
    for (const { name, path: resolve } of pages.filter((p) => !routeFilter || routeFilter.has(p.name))) {
      test(name, async ({ page, hasTouch }, testInfo) => {
        const resolved = await resolve(dataset, page);
        test.skip(resolved === null, `the ${dataset} dataset has no tournament`);
        await openStable(page, appUrl(dataset) + resolved);
        await capture(page, testInfo, { dataset, name, touch: hasTouch, tiled: true });
      });
    }
  });
}

test.describe("office states", () => {
  for (const state of STATES.filter((s) => !stateFilter || stateFilter.has(s.name))) {
    test(state.name, async ({ page, hasTouch, viewport }, testInfo) => {
      test.skip(state.narrowOnly && viewport!.width >= 1024, "the tab bar and its More sheet are only below 1024px");
      await openStable(page, appUrl("office") + state.path);
      await state.open(page);
      await capture(page, testInfo, { dataset: "office", name: `state-${state.name}`, touch: hasTouch, tiled: false });
    });
  }
});
