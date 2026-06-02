import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getCacheHeadersForRequest } from "@/lib/server/http";
import { generateAuthToken, isTokenValid, extractAuthToken } from "@/lib/server/auth";

describe("auth-aware caching", () => {
  const sharedSecretEnv = process.env.PONGHUB_SHARED_SECRET;

  beforeEach(() => {
    process.env.PONGHUB_SHARED_SECRET = "test-secret";
  });

  afterEach(() => {
    if (sharedSecretEnv === undefined) {
      delete process.env.PONGHUB_SHARED_SECRET;
    } else {
      process.env.PONGHUB_SHARED_SECRET = sharedSecretEnv;
    }
  });

  describe("getCacheHeadersForRequest", () => {
    it("returns short CDN TTL for unauthenticated requests", () => {
      const request = new Request("http://localhost:3000/api/test");
      const headers = getCacheHeadersForRequest(request);

      // Unauth = short TTL so mutations are reflected quickly: 5s CDN + 30s SWR
      expect(headers.cdnTtlSeconds).toBe(5);
      expect(headers.staleWhileRevalidateSeconds).toBe(30);
      expect(headers.browserTtlSeconds).toBe(0);
    });

    it("returns no-cache headers when request disables caching", () => {
      const request = new Request("http://localhost:3000/api/test", {
        headers: {
          "Cache-Control": "no-cache",
        },
      });

      const headers = getCacheHeadersForRequest(request);

      expect(headers.cdnTtlSeconds).toBe(0);
      expect(headers.browserTtlSeconds).toBe(0);
      expect(headers.staleWhileRevalidateSeconds).toBe(0);
    });

    it("returns no-cache headers for authenticated requests with valid token", () => {
      const token = generateAuthToken();
      const request = new Request("http://localhost:3000/api/test", {
        headers: {
          "X-Ponghub-Token": token,
        },
      });

      const headers = getCacheHeadersForRequest(request);

      // Authenticated = no caching
      expect(headers.cdnTtlSeconds).toBe(0);
      expect(headers.browserTtlSeconds).toBe(0);
      expect(headers.staleWhileRevalidateSeconds).toBe(0);
    });

    it("returns aggressive cache for authenticated requests with invalid token", () => {
      const request = new Request("http://localhost:3000/api/test", {
        headers: {
          "X-Ponghub-Token": "invalid-token-here",
        },
      });

      const headers = getCacheHeadersForRequest(request);

      // Invalid token = unauthenticated = aggressive cache
      expect(headers.cdnTtlSeconds).toBeGreaterThan(0);
    });

    it("respects Bearer authorization header", () => {
      const token = generateAuthToken();
      const request = new Request("http://localhost:3000/api/test", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const headers = getCacheHeadersForRequest(request);

      // Valid Bearer token = no cache
      expect(headers.cdnTtlSeconds).toBe(0);
    });
  });

  describe("token validation in requests", () => {
    it("correctly identifies valid tokens in requests", () => {
      const token = generateAuthToken();
      const request = new Request("http://localhost:3000/api/test", {
        headers: {
          "X-Ponghub-Token": token,
        },
      });

      const extracted = extractAuthToken(request);
      expect(extracted).toBe(token);
      expect(isTokenValid(extracted ?? "")).toBe(true);
    });

    it("returns null for requests without auth headers", () => {
      const request = new Request("http://localhost:3000/api/test");
      const extracted = extractAuthToken(request);
      expect(extracted).toBeNull();
    });

    it("validates token format and rejects malformed tokens", () => {
      const validToken = generateAuthToken();
      expect(isTokenValid(validToken)).toBe(true);
      expect(isTokenValid("malformed-token")).toBe(false);
      expect(isTokenValid("")).toBe(false);
    });
  });
});
