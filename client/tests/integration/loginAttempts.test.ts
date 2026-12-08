import { afterEach, describe, expect, it, vi } from "vitest";
import { SHARED_SECRET, request } from "./harness/api";

// The login attempt limit: 10 wrong codes from one IP block it for 15
// minutes from the first wrong code. Only wrong codes count, and a correct
// sign-in clears them.

const signIn = (code: string, ip = "203.0.113.7") =>
  request<{ token?: string; error?: string }>("POST", "/backend/auth/login", { body: { code }, headers: { "x-real-ip": ip } });
const wrong = async (times: number, ip?: string) => {
  for (let i = 0; i < times; i++) expect((await signIn(`guess-${i}`, ip)).status).toBe(401);
};

afterEach(() => {
  vi.useRealTimers();
});

describe("login attempt limit", () => {
  it("blocks an IP after 10 wrong codes, even for the right code, and says how long", async () => {
    await wrong(10);
    const blocked = await signIn("guess-11");
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many wrong codes. Try again in 15 minutes." });
    expect(blocked.headers.get("Retry-After")).toBe("900");
    expect(blocked.headers.get("Cache-Control")).toContain("no-store");

    const rightCode = await signIn(SHARED_SECRET);
    expect(rightCode.status).toBe(429);
    expect(rightCode.body.token).toBeUndefined();
  });

  it("lets the IP try again once 15 minutes have passed since its first wrong code", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
    await wrong(1);
    vi.setSystemTime(new Date("2026-01-01T12:05:00Z"));
    await wrong(9);
    expect((await signIn(SHARED_SECRET)).body).toEqual({ error: "Too many wrong codes. Try again in 10 minutes." });

    vi.setSystemTime(new Date("2026-01-01T12:15:00Z"));
    expect((await signIn(SHARED_SECRET)).status).toBe(200);
  });

  it("counts only wrong codes, and a correct sign-in clears them", async () => {
    await wrong(9);
    expect((await signIn(SHARED_SECRET)).status).toBe(200);
    expect((await signIn(SHARED_SECRET)).status).toBe(200);
    await wrong(9);
    expect((await signIn(SHARED_SECRET)).status).toBe(200);
  });

  it("counts each IP on its own", async () => {
    await wrong(10, "203.0.113.7");
    expect((await signIn(SHARED_SECRET, "203.0.113.7")).status).toBe(429);
    expect((await signIn(SHARED_SECRET, "198.51.100.2")).status).toBe(200);
  });

  it("uses the first x-forwarded-for address when x-real-ip is missing", async () => {
    const viaProxy = (code: string) =>
      request("POST", "/backend/auth/login", { body: { code }, headers: { "x-forwarded-for": "192.0.2.4, 10.0.0.1" } });
    for (let i = 0; i < 10; i++) expect((await viaProxy("nope")).status).toBe(401);
    expect((await viaProxy(SHARED_SECRET)).status).toBe(429);
    expect((await signIn(SHARED_SECRET, "10.0.0.1")).status).toBe(200);
  });
});
