import "server-only";

import { NextResponse } from "next/server";
import { HttpError, ServerError } from "@/lib/server/errors";
import { authEnabled, extractAuthToken, isTokenValid } from "@/lib/server/auth";

const DEFAULT_CDN_TTL_SECONDS = 5;
const DEFAULT_SWR_SECONDS = 30;

type CacheOptions = {
  cdnTtlSeconds?: number;
  staleWhileRevalidateSeconds?: number;
  browserTtlSeconds?: number;
  noStore?: boolean;
};

const isTruthy = (value: string | undefined): boolean => {
  if (!value) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized !== "0" && normalized !== "false" && normalized !== "no" && normalized !== "off";
};

const isCacheDisabled = (): boolean => {
  if (process.env.NODE_ENV !== "production") {
    return true;
  }
  return isTruthy(process.env.PONGHUB_DISABLE_CDN_CACHE);
};

export function getCacheHeadersForRequest(request: Request): CacheOptions {
  const cacheControl = request.headers.get("cache-control") ?? "";
  const pragma = request.headers.get("pragma") ?? "";
  const cacheControlValue = cacheControl.trim().toLowerCase();
  const pragmaValue = pragma.trim().toLowerCase();
  const requestDisablesCache =
    cacheControlValue.includes("no-cache") ||
    cacheControlValue.includes("no-store") ||
    cacheControlValue.includes("max-age=0") ||
    pragmaValue.includes("no-cache");
  if (requestDisablesCache) {
    return {
      cdnTtlSeconds: 0,
      browserTtlSeconds: 0,
      staleWhileRevalidateSeconds: 0,
      noStore: true,
    };
  }
  const authToken = extractAuthToken(request);
  if (authEnabled() && authToken && isTokenValid(authToken)) {
    // Authenticated: no caching, always fetch fresh
    return {
      cdnTtlSeconds: 0,
      browserTtlSeconds: 0,
      staleWhileRevalidateSeconds: 0,
      noStore: true,
    };
  }
  // Unauthenticated: short TTL so mutations are reflected quickly
  return { cdnTtlSeconds: DEFAULT_CDN_TTL_SECONDS, staleWhileRevalidateSeconds: DEFAULT_SWR_SECONDS, browserTtlSeconds: 0 };
}

export function applyNoStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function applyCdnCache(
  response: NextResponse,
  options: CacheOptions = {},
): NextResponse {
  if (options.noStore) {
    return applyNoStore(response);
  }
  if (isCacheDisabled()) {
    return applyNoStore(response);
  }

  const cdnTtl = options.cdnTtlSeconds ?? DEFAULT_CDN_TTL_SECONDS;
  const swr = options.staleWhileRevalidateSeconds ?? DEFAULT_SWR_SECONDS;
  const browserTtl = options.browserTtlSeconds ?? 0;

  const directives = ["public", `max-age=${browserTtl}`, `s-maxage=${cdnTtl}`];
  if (swr > 0) {
    directives.push(`stale-while-revalidate=${swr}`);
  }

  response.headers.set("Cache-Control", directives.join(", "));
  return response;
}

export function jsonNoStore(data: unknown, init?: ResponseInit): NextResponse {
  const response = NextResponse.json(data, init);
  return applyNoStore(response);
}

export function jsonWithCache(
  data: unknown,
  init?: ResponseInit,
  options?: CacheOptions,
): NextResponse {
  const response = NextResponse.json(data, init);
  return applyCdnCache(response, options);
}

export function jsonError(message: string, status: number) {
  return jsonNoStore({ error: message }, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof HttpError) {
    return jsonError(error.message, error.status);
  }

  const message = error instanceof Error ? error.message : "Unexpected error";
  const serverError = new ServerError(message);
  return jsonError(serverError.message, serverError.status);
}
