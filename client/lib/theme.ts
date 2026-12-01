/**
 * Design-token registry — single source of truth for theme class names.
 *
 * Primitive color values live as CSS variables in app/globals.css (:root).
 * This file maps semantic roles → Tailwind utility strings so components
 * never reference raw colors or arbitrary oklch values directly.
 *
 * To change a color:   update the CSS variable in globals.css :root
 * To change which token a role uses: update the class string below
 */

/** Uniform rank badge style applied to all leaderboard positions. */
export const rankStyle = {
  text: "text-foreground",
  size: "font-display text-xl leading-none",
};

/**
 * A page section: bare on the page background on phones, a card from `md`
 * (docs/design-principles.md, "Mobile first" 3). Never put a tile inside one.
 */
export const panelStyle = "md:rounded-2xl md:border md:border-border md:bg-card md:p-6";

/** A discrete tile (one stat, one record). A card at every width, never inside another card. */
export const tileStyle = "rounded-xl border border-border bg-card p-4";

/** A section heading inside a page. */
export const sectionHeadingStyle = "text-lg font-semibold text-foreground";
