'use client';

import { useState } from 'react';
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { resolveThemeName, themes, type ThemeName } from '@/lib/themes';
import { applyTheme } from '@/components/shell/applyTheme';

const themeNames = Object.keys(themes) as ThemeName[];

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
