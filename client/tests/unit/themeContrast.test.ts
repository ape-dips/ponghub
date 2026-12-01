import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/colorContrast";
import { ACTIVE_THEME, resolveThemeName, themes, themeToCss, type ThemeTokens } from "@/lib/themes";

type Token = keyof ThemeTokens;

/** WCAG AA 1.4.3 — body text. */
const TEXT = 4.5;
/** WCAG AA 1.4.11 — focus rings, input borders, chart lines, badges. */
const NON_TEXT = 3;

const textPairs: Array<[Token, Token[]]> = [
  ["foreground", ["background", "card", "muted"]],
  ["card-foreground", ["card"]],
  ["popover-foreground", ["popover"]],
  ["secondary-foreground", ["secondary"]],
  ["muted-foreground", ["background", "card", "muted", "popover"]],
  ["primary-foreground", ["primary"]],
  ["accent-foreground", ["accent"]],
  ["destructive-foreground", ["destructive"]],
  ["highlight", ["background", "card", "popover"]],
  ["destructive", ["background", "card"]],
  ["win", ["background", "card", "popover"]],
  ["loss", ["background", "card", "popover"]],
  ["warning", ["background", "card", "popover"]],
  ["streak", ["background", "card"]],
];

const nonTextPairs: Array<[Token, Token[]]> = [
  ["ring", ["background", "card"]],
  ["input", ["background", "card"]],
  ["rank-2", ["card"]],
  ["rank-3", ["card"]],
  ["chart-1", ["card"]],
  ["chart-2", ["card"]],
  ["chart-3", ["card"]],
  ["chart-4", ["card"]],
  ["chart-5", ["card"]],
];

const cases = (pairs: Array<[Token, Token[]]>, minimum: number) =>
  Object.entries(themes).flatMap(([name, theme]) =>
    pairs.flatMap(([fg, backgrounds]) =>
      backgrounds.map((bg) => ({ name, fg, bg, minimum, tokens: theme.tokens })),
    ),
  );

describe("theme contrast (WCAG AA)", () => {
  it.each(cases(textPairs, TEXT))("$name: $fg on $bg ≥ $minimum:1", ({ fg, bg, minimum, tokens }) => {
    expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(minimum);
  });

  it.each(cases(nonTextPairs, NON_TEXT))("$name: $fg against $bg ≥ $minimum:1", ({ fg, bg, minimum, tokens }) => {
    expect(contrastRatio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(minimum);
  });
});

describe("contrastRatio", () => {
  it("matches the WCAG extremes", () => {
    expect(contrastRatio("oklch(1 0 0)", "oklch(0 0 0)")).toBeCloseTo(21, 1);
    expect(contrastRatio("oklch(0.5 0 0)", "oklch(0.5 0 0)")).toBe(1);
  });

  it("rejects colors it cannot evaluate", () => {
    expect(() => contrastRatio("#ffffff", "oklch(0 0 0)")).toThrow(/oklch/);
  });
});

describe("themeToCss", () => {
  it("emits every token plus derived sidebar tokens and color-scheme", () => {
    const css = themeToCss(themes.coffee);
    expect(css).toMatch(/^:root\{color-scheme:light;/);
    expect(css).toContain(`--primary:${themes.coffee.tokens.primary};`);
    expect(css).toContain(`--sidebar-ring:${themes.coffee.tokens.ring};`);
  });
});

describe("resolveThemeName", () => {
  it("accepts known themes and falls back to the site default otherwise", () => {
    expect(resolveThemeName("coffee")).toBe("coffee");
    expect(resolveThemeName(undefined)).toBe(ACTIVE_THEME);
    expect(resolveThemeName("not-a-theme")).toBe(ACTIVE_THEME);
    expect(resolveThemeName("toString")).toBe(ACTIVE_THEME);
  });
});
