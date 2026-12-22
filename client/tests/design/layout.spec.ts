// Layout checks: measurable breakage fails, at every width and with awkward
// data. What counts is in inspect.ts ("violations"); taste stays with the
// designer (docs/design-principles.md). Tap targets under 24×24 come from axe
// (WCAG 2.2 SC 2.5.8). Known violations are KNOWN_BUGS, each with an issue.
import AxeBuilder from "@axe-core/playwright";
import { selectedDatasets, type Dataset } from "./apps";
import { appUrl, expect, openStable, pages, STATES, test } from "./fixtures";
import { inspectPage } from "./inspect";
import { routes, tournamentDisplayRoute, tournamentGroupsDisplayRoute } from "./routes.mjs";
import { renderedTextSizes } from "./tvBoard";

// DESIGN_ROUTES (page names, comma-separated) narrows the run, as for design
// shots: `pnpm verify` checks only the pages a change can affect. Unset: all.
const routeFilter = process.env.DESIGN_ROUTES ? new Set(process.env.DESIGN_ROUTES.split(",")) : null;
const checked = (name: string) => !routeFilter || routeFilter.has(name);
/** An open state belongs to the page it opens on. */
const stateChecked = (statePath: string) => checked(routes.find((r) => r.path === statePath)?.name ?? "");

/**
 * "<viewport>/<dataset>/<page>" (or "<viewport>/states/<state>") → issue. `*` is
 * any one segment. `os` limits an entry to a platform: text width depends on the
 * fonts installed, so a few-pixel overflow can exist on Linux (CI) and not on
 * Windows. Drop the entry in the PR that fixes it.
 */
const KNOWN_BUGS: Record<string, number | { issue: number; os: NodeJS.Platform }> = {
};

async function expectSoundLayout(page: import("@playwright/test").Page, touch: boolean, include?: string) {
  const { violations } = await page.evaluate(inspectPage, { touch });
  const lines = violations.map((v) => `${v.check}: ${v.selector} "${v.text}" (${v.detail})`);
  expect(lines, "layout violations (tests/design/inspect.ts)").toEqual([]);
  if (touch) {
    let axe = new AxeBuilder({ page }).withRules(["target-size"]).exclude("nextjs-portal");
    if (include) axe = axe.include(include);
    const { violations: small } = await axe.analyze();
    const targets = small.flatMap((v) => v.nodes.map((n) => `${n.target.join(" ")}: ${n.failureSummary?.split("\n").pop()?.trim()}`));
    expect(targets, "tap targets under 24×24px (WCAG 2.5.8)").toEqual([]);
  }
  // Scrolled to the end, the tab bar (or any bottom bar) must not cover the last content.
  const scrolled = await page.evaluate(() => {
    const end = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, end);
    return end > 0;
  });
  if (scrolled) {
    const { violations: atEnd } = await page.evaluate(inspectPage, { touch });
    const covered = atEnd.filter((v) => v.check === "overlap").map((v) => `${v.selector} "${v.text}" (${v.detail})`);
    expect(covered, "overlaps at the end of the page (a bar covering the last content?)").toEqual([]);
  }
}

const knownBug = (key: string) => {
  const matches = (pattern: string) => pattern.split("/").every((part, i) => part === "*" || part === key.split("/")[i]);
  const issue = Object.entries(KNOWN_BUGS)
    .filter(([pattern]) => matches(pattern))
    .map(([, bug]) => (typeof bug === "number" ? { issue: bug, os: process.platform } : bug))
    .find((bug) => bug.os === process.platform)?.issue;
  test.fail(issue !== undefined, `KNOWN BUG: #${issue} layout violation at ${key}`);
};

for (const dataset of selectedDatasets()) {
  test.describe(dataset, () => {
    for (const { name, path } of pages.filter((p) => checked(p.name))) {
      test(name, async ({ page, hasTouch }, testInfo) => {
        knownBug(`${testInfo.project.name}/${dataset}/${name}`);
        const resolved = await path(dataset as Dataset, page);
        test.skip(resolved === null, `the ${dataset} dataset has no tournament`);
        await openStable(page, appUrl(dataset) + resolved);
        await expectSoundLayout(page, hasTouch);
      });
    }
  });
}

// The TV board is read from across the room (#440): on a 1080p TV, with the
// office tournaments (8 players; 10 in 3 groups), names are drawn at 20px or more.
test.describe("office TV board", () => {
  for (const route of [tournamentDisplayRoute, tournamentGroupsDisplayRoute].filter((r) => checked(r.name))) {
    test(`${route.name} names read from across the room`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "wide", "measured on a 1080p TV (the wide viewport)");
      if (!selectedDatasets().includes("office")) test.skip(true, "needs the office dataset");
      const resolved = await pages.find((p) => p.name === route.name)!.path("office", page);
      await openStable(page, appUrl("office") + resolved);
      const sizes = await page.evaluate(renderedTextSizes);
      expect(sizes.names.count, "names on the board").toBeGreaterThan(0);
      expect(sizes.names.min, `smallest name, in px as drawn (${JSON.stringify(sizes)})`).toBeGreaterThanOrEqual(20);
    });
  }
});

// Open states with the realistic data; the stress data adds nothing to a dialog.
test.describe("office states", () => {
  for (const state of STATES.filter((s) => stateChecked(s.path))) {
    test(state.name, async ({ page, hasTouch, viewport }, testInfo) => {
      test.skip(state.narrowOnly && viewport!.width >= 1024, "the tab bar and its More sheet are only below 1024px");
      knownBug(`${testInfo.project.name}/states/${state.name}`);
      await openStable(page, appUrl("office") + state.path);
      await state.open(page);
      await expectSoundLayout(page, hasTouch, state.name === "match-form-error" ? undefined : "[role=dialog], [role=menu]");
    });
  }
});
