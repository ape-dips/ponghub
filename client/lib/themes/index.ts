import { augusta } from "./augusta";
import { clubhouse } from "./clubhouse";
import { dusk } from "./dusk";
import { fairway } from "./fairway";
import { neon } from "./neon";
import type { Theme, ThemeTokens } from "./types";

export type { Theme, ThemeTokens } from "./types";

export const themes = { neon, clubhouse, fairway, dusk, augusta } satisfies Record<string, Theme>;

export type ThemeName = keyof typeof themes;

/**
 * The site default — change this one line to retheme the whole site.
 * Visitors can override it per browser from the leaderboard settings menu.
 */
export const ACTIVE_THEME: ThemeName = "clubhouse";

/** Cookie holding a visitor's theme choice. */
export const THEME_COOKIE = "theme";

/** Maps a cookie value to a known theme, falling back to the site default. */
export function resolveThemeName(value: string | undefined): ThemeName {
  return value !== undefined && Object.hasOwn(themes, value) ? (value as ThemeName) : ACTIVE_THEME;
}

/** Tokens not worth hand-tuning per theme, derived from the core palette. */
function derivedTokens(tokens: ThemeTokens): Record<string, string> {
  return {
    sidebar: tokens.background,
    "sidebar-foreground": tokens.foreground,
    "sidebar-primary": tokens.primary,
    "sidebar-primary-foreground": tokens["primary-foreground"],
    "sidebar-accent": tokens.muted,
    "sidebar-accent-foreground": tokens.foreground,
    "sidebar-border": tokens.border,
    "sidebar-ring": tokens.ring,
  };
}

/** Renders a theme as one CSS rule that sets every token as a custom property. */
export function themeToCss(theme: Theme, selector = ":root"): string {
  const declarations = Object.entries({ ...theme.tokens, ...derivedTokens(theme.tokens) })
    .map(([name, value]) => `--${name}:${value};`)
    .join("");
  return `${selector}{color-scheme:${theme.colorScheme};${declarations}}`;
}
