/**
 * WCAG 2.x contrast helpers for OKLCH theme tokens.
 *
 * Pure and dependency-free so it can run in unit tests and scripts. Only
 * opaque `oklch(L C H)` strings are supported — that is the format every
 * theme token in lib/themes uses.
 */

const OKLCH_PATTERN = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/;

type Rgb = [number, number, number];

/** Converts an `oklch(L C H)` string to linear-light sRGB, clamped to gamut. */
export function oklchToLinearRgb(value: string): Rgb {
  const match = OKLCH_PATTERN.exec(value.trim());
  if (!match) {
    throw new Error(`Unsupported color "${value}" — expected opaque oklch(L C H)`);
  }
  const [lightness, chroma, hueDegrees] = match.slice(1).map(Number);
  const hue = (hueDegrees * Math.PI) / 180;
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);

  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;

  const clamp = (channel: number) => Math.min(1, Math.max(0, channel));
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** WCAG relative luminance (0 = black, 1 = white). */
export function relativeLuminance(value: string): number {
  const [r, g, b] = oklchToLinearRgb(value);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colors, from 1 to 21. */
export function contrastRatio(first: string, second: string): number {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}
