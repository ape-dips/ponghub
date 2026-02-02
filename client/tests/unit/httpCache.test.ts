import { afterEach, describe, expect, it } from "vitest";
import { NextResponse } from "next/server";
import { applyCdnCache, jsonNoStore, jsonWithCache } from "@/lib/server/http";

const envSnapshot = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in envSnapshot)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, envSnapshot);
});

describe("cache header helpers", () => {
  it("uses no-store outside production", () => {
    process.env.NODE_ENV = "test";

    const response = applyCdnCache(NextResponse.json({ ok: true }));

    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("uses CDN cache directives in production", () => {
    process.env.NODE_ENV = "production";
    delete process.env.PONGHUB_DISABLE_CDN_CACHE;

    const response = applyCdnCache(NextResponse.json({ ok: true }));

    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=0, s-maxage=5, stale-while-revalidate=30",
    );
  });

  it("respects explicit disable flag in production", () => {
    process.env.NODE_ENV = "production";
    process.env.PONGHUB_DISABLE_CDN_CACHE = "true";

    const response = applyCdnCache(NextResponse.json({ ok: true }));

    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("json helpers apply cache policy", () => {
    process.env.NODE_ENV = "test";

    const cached = jsonWithCache({ ok: true });
    const noStore = jsonNoStore({ ok: true });

    expect(cached.headers.get("cache-control")).toBe("no-store");
    expect(noStore.headers.get("cache-control")).toBe("no-store");
  });
});
