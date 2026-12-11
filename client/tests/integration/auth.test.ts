import { describe, expect, it, vi } from "vitest";
import { HTTP_METHODS, SHARED_SECRET, anonymous, authedClient, login, request, routes } from "./harness/api";

// Every route x method the app exports, with dynamic segments filled in.
const endpoints = routes.flatMap((route) =>
  HTTP_METHODS.filter((method) => route.module[method]).map((method) => ({
    method,
    path: route.pattern.replace(/\[[^\]]+\]/g, "1"),
    label: `${method} ${route.pattern}`,
  })),
);

// Writes that are reachable without a token. Keep this list short and
// justified; anything not here must reject anonymous callers.
// The account routes are how you get a session in the first place; they refuse
// cross-site requests instead (accounts.test.ts).
const PUBLIC_WRITES = new Set([
  "POST /backend/auth/login",
  "POST /backend/auth/signup",
  "POST /backend/auth/signin",
  "POST /backend/auth/signout",
]);
// Reads that need a token, or (#264) a session: invite codes and member lists are admin-only.
const PRIVATE_READS = new Set([
  "GET /backend/admin/export",
  "GET /backend/groups/[slug]/invite",
  "GET /backend/groups/[slug]/members",
]);

const writes = endpoints.filter((e) => e.method !== "GET" && !PUBLIC_WRITES.has(e.label));
const privateReads = endpoints.filter((e) => PRIVATE_READS.has(e.label));
const publicReads = endpoints.filter((e) => e.method === "GET" && !PRIVATE_READS.has(e.label));

describe("auth sweep over every route", () => {
  it("discovers the routes", () => {
    expect(writes.length).toBeGreaterThanOrEqual(8);
    expect(publicReads.length).toBeGreaterThanOrEqual(8);
  });

  it.each([...writes, ...privateReads])("$label rejects requests without a token", async ({ method, path }) => {
    const res = await request(method, path, { body: {} });
    expect(res.status).toBe(401);
  });

  it.each([...writes, ...privateReads])("$label rejects a forged token", async ({ method, path }) => {
    const res = await request(method, path, { body: {}, token: "eyJ0eXBlIjoic2Vzc2lvbiJ9.forged" });
    expect(res.status).toBe(401);
  });

  it.each(publicReads)("$label is readable without a token", async ({ method, path }) => {
    const res = await request(method, path);
    expect(res.status).not.toBe(401);
  });

  it.each(endpoints)("$label responds with Cache-Control: no-store", async ({ method, path }) => {
    const api = await login();
    const res = await request(method, path, { body: {}, token: api.token });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("login", () => {
  it("issues a token for the shared secret that unlocks writes", async () => {
    const res = await request<{ token: string }>("POST", "/backend/auth/login", {
      body: { code: ` ${SHARED_SECRET} ` },
    });
    expect(res.status).toBe(200);
    const created = await authedClient(res.body.token).post("/backend/players", { name: "Pam" });
    expect(created.status).toBe(201);
  });

  it("rejects a wrong code with 401 and a missing code with 400", async () => {
    expect((await request("POST", "/backend/auth/login", { body: { code: "nope" } })).status).toBe(401);
    expect((await request("POST", "/backend/auth/login", { body: {} })).status).toBe(400);
    expect((await request("POST", "/backend/auth/login", { body: "not json" })).status).toBe(400);
  });

  it("rejects an expired token", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const api = await login();
    vi.setSystemTime(new Date("2026-03-01T00:00:00Z"));
    expect((await api.post("/backend/players", { name: "Pam" })).status).toBe(401);
  });

  it("reports whether auth is enabled", async () => {
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true, methods: ["password"] });
    // No shared code and no way to sign account sessions: the answer is the plain one.
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: false });
  });

  it("keeps listing the account methods when only the shared code is unset (#280)", async () => {
    // Accounts sign sessions with PONGHUB_AUTH_SECRET, not the shared code.
    vi.stubEnv("PONGHUB_AUTH_SECRET", "integration-auth-secret");
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: false, methods: ["password"] });
  });

  it("allows anonymous writes and refuses login when auth is disabled", async () => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    expect((await anonymous.post("/backend/players", { name: "Pam" })).status).toBe(201);
    expect((await request("POST", "/backend/auth/login", { body: { code: "x" } })).status).toBe(503);
  });
});
