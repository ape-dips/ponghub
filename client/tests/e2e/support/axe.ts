import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

/**
 * Scan the page in its current state and fail on serious/critical WCAG 2.1 AA
 * violations. Pass `include` to scope the scan to an open dialog or menu.
 */
export const expectNoA11yViolations = async (page: Page, include?: string) => {
  // Let route transitions and open animations finish before measuring contrast.
  await page.waitForTimeout(400);
  let builder = new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).exclude("nextjs-portal");
  if (include) {
    builder = builder.include(include);
  }
  const { violations } = await builder.analyze();
  const blocking = violations
    .filter((v) => v.impact && BLOCKING_IMPACTS.has(v.impact))
    .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }));
  expect(blocking, "serious/critical axe violations").toEqual([]);
};
