import { describe, expect, it, vi } from "vitest";
import { anonymous, login, request } from "./harness/api";
import { createLeague, siteAdmin } from "./harness/leagues";
import { legacyAdmin, legacyMember } from "./harness/roles";
import { addPlayers } from "./harness/scenario";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Role checks on writes (#263): who may change what, and which credentials
// count. The sweep in auth.test.ts covers every route; these are the edges.

const BACKUP_TOKEN = "backup-token-0123456789abcdef0123456789abcdef";

const toggleOff = () => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
  resetFeatureToggleCache();
};

// Joining the legacy league gives the account a player, named after it (#332):
// every account here is called Nora.
const players = async () => (await anonymous.get<{ name: string }[]>("/backend/players")).body.map((p) => p.name);

describe("session cookies on writes", () => {
  it("lets a league admin add a player, and the player is stored", async () => {
    const angela = await legacyAdmin();
    const res = await angela.send("POST", "/backend/players", { name: "Sindre" });
    expect(res.status).toBe(201);
    expect(await players()).toEqual(["Nora", "Sindre"]);
  });

  it("lets a member record a match", async () => {
    const { Henrik, Sindre } = await addPlayers(await login(), "Henrik", "Sindre");
    const nora = await legacyMember();
    const res = await nora.send("POST", "/backend/matches", { playerOneId: Henrik, playerTwoId: Sindre, winnerId: Henrik, scores: [11, 7] });
    expect(res.status).toBe(201);
    expect((await anonymous.get<unknown[]>("/backend/matches")).body).toHaveLength(1);
  });

  it("tells a member what role a write needs, and changes nothing", async () => {
    const res = await (await legacyMember()).send("POST", "/backend/players", { name: "Sindre" });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Only league admins can do that" });
    expect(await players()).toEqual(["Nora"]);
  });

  it("refuses a session from before sign-out everywhere with 401", async () => {
    const angela = await legacyAdmin();
    const oldCookie = angela.cookie!;
    expect((await angela.post("/backend/auth/signout?everywhere=1")).status).toBe(204);

    const res = await request("POST", "http://localhost/backend/players", {
      body: { name: "Sindre" },
      headers: { Cookie: oldCookie, Origin: "http://localhost" },
    });
    expect(res.status).toBe(401);
    expect(await players()).toEqual(["Nora"]);
  });

  it("refuses an admin of another league with 403 in the legacy league", async () => {
    const lars = await siteAdmin();
    await createLeague(lars);
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");

    const res = await lars.send("POST", "/backend/players", { name: "Sindre" });
    expect(res.status).toBe(403);
    expect(await players()).toEqual([]);
  });

  it("refuses a cookie write from another site with 403", async () => {
    const angela = await legacyAdmin();
    const res = await request("POST", "http://localhost/backend/players", {
      body: { name: "Sindre" },
      headers: { Cookie: angela.cookie!, Origin: "https://evil.test" },
    });
    expect(res.status).toBe(403);
    expect(await players()).toEqual(["Nora"]);
  });

  it("asks for credentials before checking where the request came from", async () => {
    const res = await request("POST", "http://localhost/backend/players", {
      body: { name: "Sindre" },
      headers: { Origin: "https://evil.test" },
    });
    expect(res.status).toBe(401);
  });
});

describe("the shared-code token with the accounts toggle on", () => {
  it("still acts as an admin of today's league", async () => {
    const api = await login();
    expect((await api.post("/backend/players", { name: "Sindre" })).status).toBe(201);
    expect((await api.delete("/backend/players/1")).status).toBe(204);
  });

  it("still exports, so the nightly backup keeps working until it has its own token", async () => {
    const api = await login();
    expect((await api.get("/backend/admin/export")).status).toBe(200);
  });
});

describe("accounts on but no PONGHUB_AUTH_SECRET (#287)", () => {
  // Accounts can't sign sessions then, so writes fall back to the shared code,
  // exactly as with the toggle off. Previews ran like this (#286 turned accounts on).
  it("refuses anonymous writes while the shared code is set, and writes nothing", async () => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");

    const res = await anonymous.post("/backend/players", { name: "Creed" });

    expect(res.status).toBe(401);
    expect(await players()).not.toContain("Creed");
  });

  it("still accepts the shared-code token", async () => {
    // Signed in under the same settings: shared-code tokens are signed with
    // PONGHUB_AUTH_SECRET when it's set, so one made with it won't verify without it.
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    const api = await login();

    expect((await api.post("/backend/players", { name: "Creed" })).status).toBe(201);
  });

  it("is open only when neither secret is set, as before accounts", async () => {
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");

    expect((await anonymous.post("/backend/players", { name: "Creed" })).status).toBe(201);
  });
});

describe("with the accounts toggle off", () => {
  it("accepts only the shared-code token: a valid account cookie alone is 401", async () => {
    const angela = await legacyAdmin();
    toggleOff();
    expect((await angela.send("POST", "/backend/players", { name: "Sindre" })).status).toBe(401);
    expect(await players()).toEqual(["Nora"]);

    const api = await login();
    expect((await api.post("/backend/players", { name: "Sindre" })).status).toBe(201);
  });
});

describe("the backup token", () => {
  const exportWith = (authorization: string) =>
    request("GET", "/backend/admin/export", { headers: { Authorization: authorization } });

  it.each([
    ["on", () => {}],
    ["off", toggleOff],
  ])("exports with the accounts toggle %s", async (_, setToggle) => {
    vi.stubEnv("PONGHUB_BACKUP_TOKEN", BACKUP_TOKEN);
    setToggle();
    const res = await exportWith(`Bearer ${BACKUP_TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ players: [], matches: [] });
  });

  it("refuses a wrong token, and anything while none is set", async () => {
    vi.stubEnv("PONGHUB_BACKUP_TOKEN", BACKUP_TOKEN);
    expect((await exportWith(`Bearer ${BACKUP_TOKEN}x`)).status).toBe(401);
    expect((await exportWith(`Basic ${BACKUP_TOKEN}`)).status).toBe(401);
    vi.stubEnv("PONGHUB_BACKUP_TOKEN", "");
    expect((await exportWith("Bearer ")).status).toBe(401);
    expect((await exportWith(`Bearer ${BACKUP_TOKEN}`)).status).toBe(401);
  });

  it("ignores a token too short to be safe", async () => {
    vi.stubEnv("PONGHUB_BACKUP_TOKEN", "short-token");
    expect((await exportWith("Bearer short-token")).status).toBe(401);
  });

  it.each([
    ["on", () => {}],
    ["off", toggleOff],
  ])("unlocks nothing but the export, toggle %s", async (_, setToggle) => {
    vi.stubEnv("PONGHUB_BACKUP_TOKEN", BACKUP_TOKEN);
    setToggle();
    const headers = { Authorization: `Bearer ${BACKUP_TOKEN}` };
    expect((await request("POST", "/backend/players", { body: { name: "Sindre" }, headers })).status).toBe(401);
    expect((await request("POST", "/backend/players", { body: { name: "Sindre" }, token: BACKUP_TOKEN })).status).toBe(401);
    expect((await request("GET", "/backend/admin/export", { token: BACKUP_TOKEN })).status).toBe(401);
    expect(await players()).toEqual([]);
  });
});
