import { describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { NORA, browser } from "./harness/accounts";
import { createLeague, siteAdmin, signedUp, userId } from "./harness/leagues";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Your own account (#324): change your name, download your data. Same checks as
// the other account routes: toggle (404), session (401), same origin for writes
// (403). Deleting it is Better Auth's (#433, deleteAccount.test.ts).

type Browser = ReturnType<typeof browser>;
type ErrorBody = { error?: string };

const rename = (who: Browser, name: unknown) => who.send<{ user?: { name: string } } & ErrorBody>("PATCH", "/backend/auth/me", { name });
const exportData = (who: Browser) => who.get<Record<string, unknown> & ErrorBody>("/backend/auth/me/export");

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["PATCH", "/backend/auth/me"],
    ["GET", "/backend/auth/me/export"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    const nora = await signedUp(NORA);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await nora.send(method, path, { name: "Nora B" });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("checks every self-service route makes", () => {
  it.each([
    ["PATCH", "/backend/auth/me"],
    ["GET", "/backend/auth/me/export"],
  ] as const)("%s %s needs a session", async (method, path) => {
    expect((await browser().send(method, path, { name: "Nora B" })).status).toBe(401);
  });

  it.each([
    ["PATCH", "/backend/auth/me"],
  ] as const)("%s %s refuses a request from another site", async (method, path) => {
    const nora = await signedUp(NORA);
    const res = await nora.send(method, path, { name: "Nora B" }, { Origin: "https://evil.test" });
    expect(res.status).toBe(403);
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });
});

describe("PATCH /backend/auth/me", () => {
  it("changes your name, trimmed", async () => {
    const nora = await signedUp(NORA);

    const res = await rename(nora, "  Nora Berg  ");

    expect(res.status).toBe(200);
    expect(res.body.user?.name).toBe("Nora Berg");
    expect((await nora.session()).body.user?.name).toBe("Nora Berg");
  });

  it.each([
    ["empty", "   ", "Enter your name"],
    ["missing", undefined, "Enter your name"],
    ["not text", 42, "Enter your name"],
    ["too long", "N".repeat(61), "Names can be at most 60 characters"],
  ])("refuses a name that is %s with 400", async (_, name, error) => {
    const nora = await signedUp(NORA);

    const res = await rename(nora, name);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(error);
    expect((await nora.session()).body.user?.name).toBe("Nora");
  });

  it("refuses a body that isn't JSON with 400", async () => {
    const nora = await signedUp(NORA);
    expect((await nora.send("PATCH", "/backend/auth/me", "not json")).status).toBe(400);
  });
});

describe("GET /backend/auth/me/export", () => {
  it("downloads your account, leagues and sign-in methods, never a hash", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    await nora.post("/backend/leagues/join", { code: SHARED_SECRET });
    const noraId = await userId(nora);

    const res = await exportData(nora);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="ponghub-account.json"');
    expect(res.body).toEqual({
      exportedAt: expect.any(String),
      account: { id: noraId, name: "Nora", email: NORA.email, github: null, createdAt: expect.any(String), siteAdmin: false },
      signInMethods: ["password"],
      leagues: [
        { id: harstad.id, name: "Harstad", role: "member" },
        { id: "legacy", name: expect.any(String), role: "member" },
      ],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash|tokenVersion|inviteCode/);
  });
});
