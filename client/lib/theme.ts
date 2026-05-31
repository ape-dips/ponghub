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
