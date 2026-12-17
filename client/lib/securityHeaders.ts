/**
 * Security headers (#362), shared by next.config.ts (every response) and
 * proxy.ts (the per-request CSP on pages). Follows the Next.js 16 CSP guide
 * (node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
 */

type Header = { key: string; value: string };

/**
 * On every response, pages and API routes alike. X-Frame-Options backs up
 * `frame-ancestors 'none'` for browsers without CSP level 2. The microphone is
 * allowed on our own origin only, for the voice recorder (/match/voice).
 */
export const STATIC_SECURITY_HEADERS: Header[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=()" },
];

/** API routes answer JSON (or a redirect), so they may load nothing and be framed by nobody. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

export type PageCspOptions = {
  /** `next dev`: React needs eval for its debugging information. */
  dev: boolean;
  /** Served over HTTPS only (Vercel), so stray http:// requests are upgraded. */
  https: boolean;
};

/**
 * The CSP for a page. Scripts need the request's nonce (Next.js puts it on its
 * own scripts) or must be loaded by a script that has it ('strict-dynamic'):
 * Vercel Analytics and Speed Insights, and the voice recorder's audio worklet.
 * Styles allow inline: the theme tokens, chart colours, toasts and server-
 * rendered style attributes are all inline, and a nonce can't cover attributes.
 */
export function pageCsp(nonce: string, { dev, https }: PageCspOptions): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** A fresh, unguessable nonce for one request, as in the guide. */
export const newNonce = () => Buffer.from(crypto.randomUUID()).toString("base64");
