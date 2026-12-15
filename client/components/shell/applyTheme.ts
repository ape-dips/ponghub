import { THEME_COOKIE, themes, themeToCss, type ThemeName } from "@/lib/themes";

// Used by the footer's theme picker and Settings > Appearance (#325).

/** Swaps the live palette in place — no reload, and the server picks the cookie up next request. */
export function applyTheme(name: ThemeName) {
  document.cookie = `${THEME_COOKIE}=${name}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.dataset.theme = name;
  const style = document.getElementById("theme-tokens");
  if (style) style.textContent = themeToCss(themes[name]);
  // Dark themes opt out of Dark Reader (see app/layout.tsx). Only ever add the
  // tag here: the server-rendered one belongs to React, and removing it by hand
  // can break a later re-render. Switching to a light theme drops it on next load.
  if (themes[name].colorScheme === "dark" && !document.querySelector('meta[name="darkreader-lock"]')) {
    const meta = document.createElement("meta");
    meta.name = "darkreader-lock";
    document.head.append(meta);
  }
}
