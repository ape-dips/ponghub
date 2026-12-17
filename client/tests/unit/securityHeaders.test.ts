import { describe, expect, it } from "vitest";
import { API_CSP, newNonce, pageCsp, STATIC_SECURITY_HEADERS } from "@/lib/securityHeaders";

describe("pageCsp", () => {
  it("allows scripts only with the nonce or loaded by one, in production", () => {
    expect(pageCsp("abc", { dev: false, https: true })).toBe(
      "default-src 'self'; script-src 'self' 'nonce-abc' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; " +
        "frame-ancestors 'none'; upgrade-insecure-requests",
    );
  });

  it("adds eval for next dev and leaves http alone off Vercel", () => {
    const csp = pageCsp("abc", { dev: true, https: false });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic' 'unsafe-eval';");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
});

describe("newNonce", () => {
  it("is base64 and new every time", () => {
    const nonces = new Set(Array.from({ length: 50 }, newNonce));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9+/]{48}$/);
  });
});

describe("static headers", () => {
  it("deny framing and sniffing, and allow the microphone on our own origin only", () => {
    expect(Object.fromEntries(STATIC_SECURITY_HEADERS.map((h) => [h.key, h.value]))).toEqual({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(self), geolocation=(), payment=(), usb=()",
    });
    expect(API_CSP).toBe("default-src 'none'; frame-ancestors 'none'");
  });
});
