// Layout checks: measurable breakage fails, at every width and with awkward
// data. What counts is in inspect.ts ("violations"); taste stays with the
// designer (docs/design-principles.md). Tap targets under 24×24 come from axe
// (WCAG 2.2 SC 2.5.8). Known violations are KNOWN_BUGS, each with an issue.
import AxeBuilder from "@axe-core/playwright";
import { selectedDatasets, type Dataset } from "./apps";
import { appUrl, expect, openStable, pages, STATES, test } from "./fixtures";
import { inspectPage } from "./inspect";

/** "<viewport>/<dataset>/<page>" → issue. Drop the entry when the issue is fixed. */
/** "<viewport>/<dataset>/<page>" → issue. Drop the entry in the PR that fixes it. */
const KNOWN_BUGS: Record<string, number> = {
  "phone-sm/stress/players": 213,
  "phone-sm/stress/history": 213,
  "phone/stress/history": 213,
  "phone-sm/stress/standings": 214,
  "phone-sm/stress/insights": 215,
  "phone-sm/stress/tournaments": 216,
  "phone-sm/stress/tournament": 217,
  "phone/stress/tournament": 217,
  "tablet/stress/tournament": 217,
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
}

const knownBug = (key: string) => {
  const issue = KNOWN_BUGS[key];
  test.fail(issue !== undefined, `KNOWN BUG: #${issue} layout violation at ${key}`);
};

for (const dataset of selectedDatasets()) {
  test.describe(dataset, () => {
    for (const { name, path } of pages) {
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

// Open states with the realistic data; the stress data adds nothing to a dialog.
test.describe("office states", () => {
  for (const state of STATES) {
    test(state.name, async ({ page, hasTouch, viewport }, testInfo) => {
      test.skip(state.narrowOnly && viewport!.width >= 768, "the nav is a drawer only below 768px");
      knownBug(`${testInfo.project.name}/office/${state.name}`);
      await openStable(page, appUrl("office") + state.path);
      await state.open(page);
      await expectSoundLayout(page, hasTouch, state.name === "match-form-error" ? undefined : "[role=dialog], [role=menu]");
    });
  }
});
