import { describe, expect, it, vi } from "vitest";
import { request } from "./harness/api";
import { NORA, browser } from "./harness/accounts";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Email accounts (#261): sign-up, sign-in, the session cookie and sign-out.
// What an account may write depends on its role in the league (#263, roles.test.ts).

const WEEK = 604800;

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["POST", "/backend/auth/signup"],
    ["POST", "/backend/auth/signin"],
    ["POST", "/backend/auth/signout"],
    ["GET", "/backend/auth/session"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await browser().send(method, path, NORA);

    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("leaves the shared-code sign-in working", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    const res = await request("POST", "/backend/auth/login", { body: { code: "integration-secret" } });
    expect(res.status).toBe(200);
  });
});

describe("sign-up", () => {
  it("creates the account, signs the browser in and shows who is signed in", async () => {
    const nora = browser();
    const res = await nora.signUp({ email: "  Nora@Nordlys.TEST " });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      user: { id: expect.any(String), name: "Nora", email: "nora@nordlys.test", siteAdmin: false, memberships: [] },
    });
    expect((await nora.session()).body).toEqual(res.body);
  });

  it("sets an HttpOnly, SameSite=Lax session cookie for a week, never readable by scripts", async () => {
    const res = await browser().signUp();
    const cookie = res.headers.get("set-cookie")!;

    expect(cookie).toMatch(/^ponghub_session=[\w-]+\.[\w-]+;/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain(`Max-Age=${WEEK}`);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("uses a Secure __Host- cookie over HTTPS", async () => {
    const res = await browser({ origin: "https://ponghub.test" }).signUp();
    const cookie = res.headers.get("set-cookie")!;

    expect(cookie).toMatch(/^__Host-ponghub_session=/);
    expect(cookie).toContain("Secure");
  });

  it("never sends the password or its hash back", async () => {
    const res = await browser().signUp();
    expect(JSON.stringify(res.body)).not.toMatch(/correct horse|argon2|scrypt|password/i);
  });

  it("refuses a second account for the same email, whatever its case, and keeps the first", async () => {
    await browser().signUp();
    const again = await browser().signUp({ email: "NORA@nordlys.test", password: "another password" });

    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: "An account with that email already exists" });
    expect((await browser().signIn(NORA.email, NORA.password)).status).toBe(200);
    expect((await browser().signIn(NORA.email, "another password")).status).toBe(401);
  });

  it.each([
    [{ email: "nora" }, "Enter a valid email address"],
    [{ email: "" }, "Enter a valid email address"],
    [{ email: `${"p".repeat(250)}@d.test` }, "Enter a valid email address"],
    [{ password: "seven77" }, "Passwords need at least 8 characters"],
    [{ password: "x".repeat(1025) }, "Passwords can be at most 1024 characters"],
    [{ name: "   " }, "Enter your name"],
    [{ name: "n".repeat(61) }, "Names can be at most 60 characters"],
  ])("rejects %j with 400", async (account, error) => {
    const res = await browser().signUp(account);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
  });

  it("rejects a body that isn't JSON", async () => {
    const res = await browser().send("POST", "/backend/auth/signup", "not json");
    expect(res.status).toBe(400);
  });

  it("doesn't let an account in no league change anything (roles: roles.test.ts)", async () => {
    const nora = browser();
    await nora.signUp();
    expect((await nora.post("/backend/players", { name: "Nora" })).status).toBe(403);
    expect((await nora.get<unknown[]>("/backend/players")).body).toEqual([]);
  });
});

describe("without PONGHUB_AUTH_SECRET (#280)", () => {
  it.each([
    ["POST", "/backend/auth/signup"],
    ["POST", "/backend/auth/signin"],
    ["POST", "/backend/auth/signout"],
    ["GET", "/backend/auth/session"],
  ] as const)("%s %s refuses to work, instead of signing sessions with the shared code", async (method, path) => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    const res = await browser().send(method, path, NORA);

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Accounts need PONGHUB_AUTH_SECRET" });
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("cross-site requests", () => {
  it("accepts the site opened as 127.0.0.1 when the server knows itself as localhost (#280)", async () => {
    const res = await request("POST", "http://localhost/backend/auth/signup", {
      body: NORA,
      headers: { Origin: "http://127.0.0.1:3000", Host: "127.0.0.1:3000" },
    });
    expect(res.status).toBe(201);
  });

  it("accepts the public host a proxy forwards", async () => {
    const res = await request("POST", "http://localhost/backend/auth/signup", {
      body: NORA,
      headers: { Origin: "https://ponghub.test", "X-Forwarded-Host": "ponghub.test", "X-Forwarded-Proto": "https" },
    });
    expect(res.status).toBe(201);
  });

  it("still refuses an Origin that matches neither the URL nor the Host", async () => {
    const res = await request("POST", "http://localhost/backend/auth/signup", {
      body: NORA,
      headers: { Origin: "http://127.0.0.1:3000", Host: "localhost" },
    });
    expect(res.status).toBe(403);
  });

  it.each(["/backend/auth/signup", "/backend/auth/signin", "/backend/auth/signout"])(
    "%s refuses a page on another site, and changes nothing",
    async (path) => {
      const evil = browser({ origin: "https://evil.test" });
      const res = await request("POST", `http://localhost${path}`, { body: NORA, headers: { Origin: "https://evil.test" } });
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: "Cross-site request refused" });
      expect(evil.cookie).toBeNull();
    },
  );

  it("refuses a request with neither Origin nor Sec-Fetch-Site", async () => {
    const res = await browser({ origin: "" }).signUp();
    expect(res.status).toBe(403);
    expect((await browser().signUp()).status).toBe(201);
  });

  it("accepts Sec-Fetch-Site: same-origin when the browser leaves Origin out", async () => {
    const res = await browser({ origin: "" }).send("POST", "/backend/auth/signup", NORA, { "Sec-Fetch-Site": "same-origin" });
    expect(res.status).toBe(201);
  });
});

describe("sign-in", () => {
  it("signs in with the right password, whatever the email's case", async () => {
    const { body } = await browser().signUp();
    const nora = browser();
    const res = await nora.signIn("NORA@Nordlys.test", NORA.password);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(body);
    expect((await nora.session()).body).toEqual(body);
  });

  it("answers a wrong password and an unknown email the same way", async () => {
    await browser().signUp();
    const wrongPassword = await browser().signIn(NORA.email, "wrong password");
    const unknownEmail = await browser().signIn("henrik@nordlys.test", NORA.password);

    for (const res of [wrongPassword, unknownEmail]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "Wrong email or password" });
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });

  it("rejects a missing email or password with 400", async () => {
    expect((await browser().send("POST", "/backend/auth/signin", { email: NORA.email })).status).toBe(400);
    expect((await browser().send("POST", "/backend/auth/signin", { password: NORA.password })).status).toBe(400);
  });
});

describe("session", () => {
  it("is empty without a cookie, with a forged one, or once it has expired", async () => {
    expect((await browser().session()).body).toEqual({ user: null });

    const forged = await request("GET", "/backend/auth/session", { headers: { Cookie: "ponghub_session=eyJ2IjoyfQ.forged" } });
    expect(forged.status).toBe(200);
    expect(forged.body).toEqual({ user: null });

    vi.useFakeTimers({ now: new Date("2026-12-01T12:00:00Z"), toFake: ["Date"] });
    const nora = browser();
    await nora.signUp();
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    expect((await nora.session()).body).toEqual({ user: null });
  });

  it("ignores an old shared-code token sent as the cookie", async () => {
    const login = await request<{ token: string }>("POST", "/backend/auth/login", { body: { code: "integration-secret" } });
    const res = await request("GET", "/backend/auth/session", { headers: { Cookie: `ponghub_session=${login.body.token}` } });
    expect(res.body).toEqual({ user: null });
  });
});

describe("sign-out", () => {
  it("signs this browser out and clears the cookie", async () => {
    const nora = browser();
    await nora.signUp();
    const res = await nora.post("/backend/auth/signout");

    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/^ponghub_session=;.*Max-Age=0/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await nora.session()).body).toEqual({ user: null });
  });

  it("is fine when already signed out", async () => {
    expect((await browser().post("/backend/auth/signout")).status).toBe(204);
  });

  it("can sign out every browser at once", async () => {
    const laptop = browser();
    const phone = browser();
    await laptop.signUp();
    await phone.signIn();

    expect((await laptop.post("/backend/auth/signout?everywhere=1")).status).toBe(204);

    expect((await laptop.session()).body).toEqual({ user: null });
    expect((await phone.session()).body).toEqual({ user: null });
    expect((await phone.signIn()).status).toBe(200);
    expect((await phone.session()).body).toMatchObject({ user: { email: NORA.email } });
  });

  it("needs a session to sign out everywhere", async () => {
    const res = await browser().post("/backend/auth/signout?everywhere=1");
    expect(res.status).toBe(401);
  });
});
