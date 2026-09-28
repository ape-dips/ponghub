/**
 * A theme is a flat map of CSS custom-property names (without the leading
 * `--`) to opaque `oklch(L C H)` values. Every key becomes a variable on
 * :root and is exposed as a Tailwind utility via `@theme inline` in
 * app/globals.css (e.g. `win` → `--win` → `text-win`, `bg-win/15`).
 */
export type ThemeTokens = {
  /** Page background */
  background: string;
  /** Default text */
  foreground: string;
  /** Card / panel surfaces */
  card: string;
  "card-foreground": string;
  /** Dropdown / dialog surfaces */
  popover: string;
  "popover-foreground": string;

  /** Button fill, rank-1 badge, header rule */
  primary: string;
  /** Text on a `bg-primary` fill */
  "primary-foreground": string;
  /** Primary-coloured text on background/card — links, stat figures, winners */
  highlight: string;
  /** Secondary highlight fill (legend swatches, second chart series) */
  accent: string;
  "accent-foreground": string;

  /** Subtle fills */
  secondary: string;
  "secondary-foreground": string;
  muted: string;
  /** De-emphasised text — must stay readable on background, card and muted */
  "muted-foreground": string;

  /** Delete / danger fill */
  destructive: string;
  /** Text on a `bg-destructive` fill */
  "destructive-foreground": string;
  /** Dividers, card outlines */
  border: string;
  /** Form input border */
  input: string;
  /** Keyboard focus ring */
  ring: string;

  /** Positive results — wins, rating gains */
  win: string;
  /** Negative results — losses, rating drops */
  loss: string;
  /** Inline warnings and validation messages */
  warning: string;
  /** Win-streak flame and hot-streak figures */
  streak: string;

  /** 2nd / 3rd place medals (1st place uses primary) */
  "rank-2": string;
  "rank-3": string;

  /** Chart series, in order. chart-1 / chart-2 are the A/B comparison lines. */
  "chart-1": string;
  "chart-2": string;
  "chart-3": string;
  "chart-4": string;
  "chart-5": string;
};

export type Theme = {
  /** Human-readable name shown in docs and screenshots */
  label: string;
  /** Tells the browser how to draw native controls and scrollbars */
  colorScheme: "light" | "dark";
  tokens: ThemeTokens;
};
