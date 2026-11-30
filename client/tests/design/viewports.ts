// Screen sizes the layout checks and design shots cover. 320 is the WCAG 1.4.10
// reflow width; 390 a current phone; 768 a tablet; 1280 a laptop; 1920 a wide
// monitor. Phones render at 2x, so text in their screenshots stays legible.
import type { ViewportSize } from "@playwright/test";

type Viewport = { viewport: ViewportSize; isMobile: boolean; hasTouch: boolean; deviceScaleFactor: number };

export const VIEWPORTS = {
  "phone-sm": { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  tablet: { viewport: { width: 768, height: 1024 }, isMobile: false, hasTouch: true, deviceScaleFactor: 1 },
  laptop: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
  wide: { viewport: { width: 1920, height: 1080 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
} satisfies Record<string, Viewport>;

export type ViewportName = keyof typeof VIEWPORTS;

/** Viewports picked by a comma-separated list (DESIGN_VIEWPORTS), all by default. */
export function selectedViewports(value?: string): ViewportName[] {
  const all = Object.keys(VIEWPORTS) as ViewportName[];
  if (!value) return all;
  const picked = value.split(",").map((s) => s.trim());
  const unknown = picked.filter((v) => !all.includes(v as ViewportName));
  if (unknown.length) throw new Error(`Unknown viewport(s) ${unknown.join(", ")}. Use: ${all.join(", ")}`);
  return picked as ViewportName[];
}
