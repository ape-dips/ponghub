'use client';

import { useState } from 'react';
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { resolveThemeName, THEME_COOKIE, themes, themeToCss, type ThemeName } from '@/lib/themes';

const themeNames = Object.keys(themes) as ThemeName[];

/** Swaps the live palette in place — no reload, and the server picks the cookie up next request. */
function applyTheme(name: ThemeName) {
  document.cookie = `${THEME_COOKIE}=${name}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.dataset.theme = name;
  const style = document.getElementById('theme-tokens');
  if (style) style.textContent = themeToCss(themes[name]);
  // Dark themes opt out of Dark Reader (see app/layout.tsx). Only ever add the
  // tag here: the server-rendered one belongs to React, and removing it by hand
  // can break a later re-render. Switching to a light theme drops it on next load.
  if (themes[name].colorScheme === 'dark' && !document.querySelector('meta[name="darkreader-lock"]')) {
    const meta = document.createElement('meta');
    meta.name = 'darkreader-lock';
    document.head.append(meta);
  }
}

/**
 * Theme picker for a dropdown menu. Swatch dots show each theme's own colors
 * via inline styles; that's the one place components may render palette values
 * directly, since they come from lib/themes rather than being hardcoded.
 */
export default function ThemeSwatchItems() {
  // Only rendered while the menu is open, so reading the DOM here is safe
  const [current, setCurrent] = useState<ThemeName>(() =>
    resolveThemeName(document.documentElement.dataset.theme),
  );

  return (
    <>
      <DropdownMenuLabel>Theme</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={current}
        onValueChange={(value) => {
          const name = resolveThemeName(value);
          applyTheme(name);
          setCurrent(name);
        }}
      >
        {themeNames.map((name) => {
          const { tokens, label } = themes[name];
          return (
            <DropdownMenuRadioItem
              key={name}
              value={name}
              // Keep the menu open so themes can be compared by clicking through them
              onSelect={(event) => event.preventDefault()}
            >
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="flex h-5 items-center rounded-full border border-border px-1"
                  style={{ backgroundColor: tokens.background }}
                >
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: tokens.primary }} />
                  <span className="-ml-1 h-3 w-3 rounded-full" style={{ backgroundColor: tokens.accent }} />
                </span>
                {label}
              </span>
            </DropdownMenuRadioItem>
          );
        })}
      </DropdownMenuRadioGroup>
    </>
  );
}
