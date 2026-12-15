"use client";

import { useSyncExternalStore } from "react";
import { applyTheme } from "@/components/shell/applyTheme";
import { resolveThemeName, themes, type ThemeName } from "@/lib/themes";
import { SettingsSection } from "./SettingsFrame";
import { HELP } from "./parts";

const themeNames = Object.keys(themes) as ThemeName[];

// The theme lives on <html data-theme>, which the footer's picker can change too.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const currentTheme = () => resolveThemeName(document.documentElement.dataset.theme);
const noTheme = () => null;

/**
 * Settings > Appearance (#325): the theme, as cards with each theme's own
 * colours. Saved on this device, like the footer's picker. The swatches use
 * inline styles from lib/themes, the one place components show palette values.
 */
export default function AppearanceSection() {
  const current = useSyncExternalStore(subscribe, currentTheme, noTheme);
  return (
    <SettingsSection title="Appearance">
      <fieldset>
        <legend className="sr-only">Theme</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
          {themeNames.map((name) => {
            const { label, tokens, colorScheme } = themes[name];
            return (
              <label
                key={name}
                className="flex cursor-pointer flex-col gap-2.5 rounded-xl border border-border bg-card p-3 text-card-foreground transition-colors has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              >
                <input type="radio" name="theme" value={name} checked={current === name} onChange={() => applyTheme(name)} className="sr-only" />
                <span aria-hidden="true" className="flex h-14 items-end gap-1.5 rounded-lg border border-border p-2" style={{ backgroundColor: tokens.background }}>
                  <span className="size-4 rounded" style={{ backgroundColor: tokens.card }} />
                  <span className="size-4 rounded" style={{ backgroundColor: tokens.primary }} />
                  <span className="size-4 rounded" style={{ backgroundColor: tokens.win }} />
                </span>
                <span className="flex items-baseline justify-between gap-2 text-sm font-medium">
                  <span className="min-w-0 break-words">{label}</span>
                  <span className="shrink-0 font-normal text-muted-foreground">{colorScheme === "light" ? "Light" : "Dark"}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className={HELP}>Saved on this device. Each season&apos;s winner picks the next season&apos;s theme.</p>
    </SettingsSection>
  );
}
