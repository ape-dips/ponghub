import { beforeAll, describe, expect, it, vi } from "vitest";
import { request } from "./harness/api";
import { NORA, browser } from "./harness/accounts";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Accounts (#257) around Better Auth, which signs people up, in and out (#353,
// #356; its own tests are betterAuth*.test.ts): the toggle, our session route,
// and the same-site check on our own account writes. What an account may write
// depends on its role in the league (#263, roles.test.ts).

const renamed = { name: "Nora Nordlys" };

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["POST", "/backend/auth/sign-up/email"],
    ["POST", "/backend/auth/sign-in/email"],
    ["POST", "/backend/auth/sign-out"],
    ["GET", "/backend/auth/session"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await browser().send(method, path, NORA);

    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("leaves the shared-code sign-in working", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    const res = await request("POST", "/backend/auth/login", { body: { code: "integration-secret" } });
    expect(res.status).toBe(200);
  });
});

describe("the hand-written sign-in (#356)", () => {
  beforeAll(migrateAuthDatabase);

  it.each(["/backend/auth/signup", "/backend/auth/signin", "/backend/auth/signout"])("POST %s is gone", async (path) => {
    const res = await browser().send("POST", path, NORA);
    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("GET /backend/auth/session", () => {
  it("shows who is signed in once Better Auth has verified the email", async () => {
    const nora = browser();
    const res = await nora.signUp({ email: "Nora@Nordlys.TEST" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { id: expect.any(String), name: "Nora", email: "nora@nordlys.test", siteAdmin: false, memberships: [] },
    });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(JSON.stringify(res.body)).not.toMatch(/correct horse|scrypt|password/i);
  });

  it("is empty without a cookie, or with a forged one", async () => {
    expect((await browser().session()).body).toEqual({ user: null });

    const forged = await request("GET", "/backend/auth/session", {
      headers: { Cookie: "better-auth.session_token=forged.AAAA" },
    });
    expect(forged.status).toBe(200);
    expect(forged.body).toEqual({ user: null });
  });

  it("ignores a shared-code token sent as a cookie", async () => {
    const login = await request<{ token: string }>("POST", "/backend/auth/login", { body: { code: "integration-secret" } });
    for (const name of ["ponghub_session", "better-auth.session_token"]) {
      const res = await request("GET", "/backend/auth/session", { headers: { Cookie: `${name}=${login.body.token}` } });
      expect(res.body).toEqual({ user: null });
    }
  });

  it("refuses to work without PONGHUB_AUTH_SECRET (#280)", async () => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    const res = await browser().session();

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Accounts need PONGHUB_AUTH_SECRET" });
  });

  it("doesn't let an account in no league change anything (roles: roles.test.ts)", async () => {
    const nora = browser();
    await nora.signUp();
    expect((await nora.post("/backend/players", { name: "Nora" })).status).toBe(403);
    expect((await nora.get<unknown[]>("/backend/players")).body).toEqual([]);
  });
});

describe("cross-site requests to our account routes", () => {
  /** Nora, signed in, renaming herself with these headers besides her cookie. */
  async function rename(headers: Record<string, string>) {
    const nora = browser();
    await nora.signUp();
    return request("PATCH", "http://localhost/backend/auth/me", { body: renamed, headers: { Cookie: nora.cookie!, ...headers } });
  }

  it("accepts the site opened as 127.0.0.1 when the server knows itself as localhost (#280)", async () => {
    const res = await rename({ Origin: "http://127.0.0.1:3000", Host: "127.0.0.1:3000" });
    expect(res.status).toBe(200);
  });

  it("accepts the public host a proxy forwards", async () => {
    const res = await rename({ Origin: "https://ponghub.test", "X-Forwarded-Host": "ponghub.test", "X-Forwarded-Proto": "https" });
    expect(res.status).toBe(200);
  });

  it("still refuses an Origin that matches neither the URL nor the Host", async () => {
    const res = await rename({ Origin: "http://127.0.0.1:3000", Host: "localhost" });
    expect(res.status).toBe(403);
  });

  it("refuses a page on another site", async () => {
    const res = await rename({ Origin: "https://evil.test" });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Cross-site request refused" });
  });

  it("refuses a request with neither Origin nor Sec-Fetch-Site", async () => {
    const nora = browser();
    await nora.signUp();
    const res = await nora.send("PATCH", "/backend/auth/me", renamed, { Origin: "" });

    expect(res.status).toBe(403);
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });

  it("accepts Sec-Fetch-Site: same-origin when the browser leaves Origin out", async () => {
    const nora = browser();
    await nora.signUp();
    const res = await nora.send("PATCH", "/backend/auth/me", renamed, { Origin: "", "Sec-Fetch-Site": "same-origin" });

    expect(res.status).toBe(200);
    expect((await nora.session()).body.user?.name).toBe("Nora Nordlys");
  });
});
