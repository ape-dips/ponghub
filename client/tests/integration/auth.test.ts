import { describe, expect, it, vi } from "vitest";
import { HTTP_METHODS, SHARED_SECRET, anonymous, authedClient, login, request, routes } from "./harness/api";
import { legacyAdmin, legacyMember, outsider, siteAdminOnly } from "./harness/roles";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Every route x method the app exports, with dynamic segments filled in. The
// group segment (#265) gets a group that exists, the legacy one ("office"), so
// the role checks are reached instead of a 404 for an unknown group.
const endpoints = routes.flatMap((route) =>
  HTTP_METHODS.filter((method) => route.module[method]).map((method) => ({
    method,
    path: route.pattern.replace("[group]", "office").replace(/\[[^\]]+\]/g, "1"),
    label: `${method} ${route.pattern}`,
  })),
);

// A league route's twin in the group-scoped tree: /backend/x -> /backend/group/[group]/x.
const GROUP_TREE = "/backend/group/[group]/";
const groupTwin = (label: string) => label.replace(" /backend/", ` ${GROUP_TREE}`);
const withGroupTwins = (labels: string[]) => [...labels, ...labels.map(groupTwin)];
const inGroupTree = (label: string) => label.includes(` ${GROUP_TREE}`);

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
// Reads that need a token.
const PRIVATE_READS = new Set(["GET /backend/admin/export"]);
// Reads that need a session (#264): a group's invite code and member list are for
// its admins. They answer 404 while the toggle is off, and check their own rules
// (groupInvite.test.ts, groupMembers.test.ts).
const GROUP_ADMIN_READS = new Set(["GET /backend/groups/[slug]/invite", "GET /backend/groups/[slug]/members"]);

// Every other write is classified by the least role that may make it in a group
// (#263, lib/server/accounts/permissions.ts). A new write route fails the
// sweep until it is put in exactly one of these, deliberately.
// Each league write exists twice, at /backend/... (the legacy group) and at
// /backend/group/[group]/... (#265), with the same level in both.
const MEMBER_WRITES = new Set([
  ...withGroupTwins([
    "POST /backend/matches",
    "PUT /backend/matches/[matchId]",
    "PUT /backend/tournaments/[tournamentId]/matches/[matchId]",
  ]),
  // Recording by voice proposes a match (saving is POST /backend/matches), and costs an Azure call.
  // Legacy group only for now: no group-tree twin yet.
  "POST /backend/voice",
  "POST /backend/voice/interpret",
  "POST /backend/voice/collect",
]);
const ADMIN_WRITES = new Set(
  withGroupTwins([
    "DELETE /backend/matches/[matchId]",
    "POST /backend/players",
    "PUT /backend/players/[playerId]",
    "DELETE /backend/players/[playerId]",
    "POST /backend/tournaments",
    "PATCH /backend/tournaments/[tournamentId]",
    "DELETE /backend/tournaments/[tournamentId]",
  ]),
);
// Writes about accounts and the group registry rather than one group's data.
// They need a session and check their own rules (groups.test.ts, groupJoin.test.ts,
// and for managing a group, groupInvite.test.ts and groupMembers.test.ts, #264).
const ACCOUNT_WRITES = new Set([
  "POST /backend/groups",
  "POST /backend/groups/join",
  "POST /backend/groups/[slug]/invite",
  "PUT /backend/groups/[slug]/members/[userId]",
  "DELETE /backend/groups/[slug]/members/[userId]",
]);

const writes = endpoints.filter((e) => e.method !== "GET" && !PUBLIC_WRITES.has(e.label));
const privateReads = endpoints.filter((e) => PRIVATE_READS.has(e.label));
const groupAdminReads = endpoints.filter((e) => GROUP_ADMIN_READS.has(e.label));
const publicReads = endpoints.filter(
  (e) => e.method === "GET" && !PRIVATE_READS.has(e.label) && !GROUP_ADMIN_READS.has(e.label),
);
const memberWrites = writes.filter((e) => MEMBER_WRITES.has(e.label));
const adminWrites = writes.filter((e) => ADMIN_WRITES.has(e.label));
const groupWrites = [...memberWrites, ...adminWrites];
const legacyGroupWrites = groupWrites.filter((e) => !inGroupTree(e.label));
const groupTree = endpoints.filter((e) => inGroupTree(e.label));
// The league routes: everything at /backend/... with a twin in the group tree.
const allLabels = new Set(endpoints.map((e) => e.label));
const leagueRoutes = endpoints.filter((e) => !inGroupTree(e.label) && allLabels.has(groupTwin(e.label)));

describe("auth sweep over every route", () => {
  it("discovers the routes", () => {
    expect(writes.length).toBeGreaterThanOrEqual(8);
    expect(publicReads.length).toBeGreaterThanOrEqual(8);
  });

  it("mirrors every league route, read or write, in the group tree", () => {
    expect(groupTree.map((e) => e.label).sort()).toEqual(leagueRoutes.map((e) => groupTwin(e.label)).sort());
    expect(leagueRoutes.map((e) => e.label).sort()).toEqual(
      [
        "GET /backend/matches",
        "POST /backend/matches",
        "PUT /backend/matches/[matchId]",
        "DELETE /backend/matches/[matchId]",
        "GET /backend/matchup",
        "GET /backend/players",
        "POST /backend/players",
        "PUT /backend/players/[playerId]",
        "DELETE /backend/players/[playerId]",
        "GET /backend/players/[playerId]/matchups",
        "GET /backend/seasons",
        "GET /backend/seasons/current",
        "GET /backend/stats",
        "GET /backend/tournaments",
        "POST /backend/tournaments",
        "GET /backend/tournaments/[tournamentId]",
        "PATCH /backend/tournaments/[tournamentId]",
        "DELETE /backend/tournaments/[tournamentId]",
        "PUT /backend/tournaments/[tournamentId]/matches/[matchId]",
      ].sort(),
    );
  });

  it.each([...writes, ...privateReads, ...groupAdminReads])("$label rejects requests without a token", async ({ method, path }) => {
    const res = await request(method, path, { body: {} });
    expect(res.status).toBe(401);
  });

  it.each([...writes, ...privateReads, ...groupAdminReads])("$label rejects a forged token", async ({ method, path }) => {
    const res = await request(method, path, { body: {}, token: "eyJ0eXBlIjoic2Vzc2lvbiJ9.forged" });
    expect(res.status).toBe(401);
  });

  it.each(writes)("$label is classified as exactly one of member, admin or account writes", ({ label }) => {
    const sets = [MEMBER_WRITES, ADMIN_WRITES, ACCOUNT_WRITES].filter((set) => set.has(label));
    expect(sets).toHaveLength(1);
  });

  it("classifies only routes that exist", () => {
    const labels = new Set(endpoints.map((e) => e.label));
    const listed = [...PUBLIC_WRITES, ...PRIVATE_READS, ...GROUP_ADMIN_READS, ...MEMBER_WRITES, ...ADMIN_WRITES, ...ACCOUNT_WRITES];
    expect(listed.filter((label) => !labels.has(label))).toEqual([]);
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

// Session cookies with the accounts toggle on (setup.ts turns it on). A
// "let through" write may still fail validation or find nothing (400/404).
describe("roles on every group write", () => {
  it.each(adminWrites)("$label refuses a member with 403", async ({ method, path }) => {
    const res = await (await legacyMember()).send(method, path, {});
    expect(res.status).toBe(403);
  });

  it.each(memberWrites)("$label lets a member through", async ({ method, path }) => {
    const res = await (await legacyMember()).send(method, path, {});
    expect([401, 403]).not.toContain(res.status);
  });

  it.each(groupWrites)("$label lets a group admin through", async ({ method, path }) => {
    const res = await (await legacyAdmin()).send(method, path, {});
    expect([401, 403]).not.toContain(res.status);
  });

  it.each(groupWrites)("$label lets a site admin through without a membership", async ({ method, path }) => {
    const res = await (await siteAdminOnly()).send(method, path, {});
    expect([401, 403]).not.toContain(res.status);
  });

  it.each(groupWrites)("$label refuses a signed-in user in no group with 403", async ({ method, path }) => {
    const res = await (await outsider()).send(method, path, {});
    expect(res.status).toBe(403);
  });

  it.each(privateReads)("$label is for site admins only", async ({ method, path }) => {
    expect((await (await legacyMember()).send(method, path)).status).toBe(403);
    expect((await (await legacyAdmin()).send(method, path)).status).toBe(403);
    expect((await (await siteAdminOnly()).send(method, path)).status).toBe(200);
  });
});

// Production today: the toggle off must leave auth exactly as it was before
// accounts. The account writes and the group tree (#265) don't exist then
// (404, accounts.test.ts and below), so the checks after that are for /backend/....
describe("with the accounts toggle off", () => {
  const toggleOff = () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
  };

  it.each(groupTree)("$label answers 404, with or without the shared-code token", async ({ method, path }) => {
    const api = await login();
    toggleOff();
    expect((await request(method, path, { body: {} })).status).toBe(404);
    expect((await request(method, path, { body: {}, token: api.token })).status).toBe(404);
  });

  it.each([...legacyGroupWrites, ...privateReads])("$label rejects requests without a token", async ({ method, path }) => {
    toggleOff();
    expect((await request(method, path, { body: {} })).status).toBe(401);
  });

  it.each([...legacyGroupWrites, ...privateReads])("$label rejects a forged token", async ({ method, path }) => {
    toggleOff();
    const res = await request(method, path, { body: {}, token: "eyJ0eXBlIjoic2Vzc2lvbiJ9.forged" });
    expect(res.status).toBe(401);
  });

  it.each([...legacyGroupWrites, ...privateReads])("$label ignores a site admin's session cookie: 401", async ({ method, path }) => {
    const hilde = await siteAdminOnly();
    toggleOff();
    expect((await hilde.send(method, path, {})).status).toBe(401);
  });

  it.each([...legacyGroupWrites, ...privateReads])("$label accepts the shared-code token, never with 403", async ({ method, path }) => {
    const api = await login();
    toggleOff();
    const res = await request(method, path, { body: {}, token: api.token, headers: { Origin: "https://evil.test" } });
    expect([401, 403]).not.toContain(res.status);
  });
});

describe("login", () => {
  it("issues a token for the shared secret that unlocks writes", async () => {
    const res = await request<{ token: string }>("POST", "/backend/auth/login", {
      body: { code: ` ${SHARED_SECRET} ` },
    });
    expect(res.status).toBe(200);
    const created = await authedClient(res.body.token).post("/backend/players", { name: "Ida" });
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
    expect((await api.post("/backend/players", { name: "Ida" })).status).toBe(401);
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
    // Disabled means neither the shared code nor PONGHUB_AUTH_SECRET (which accounts need) is set.
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "");
    expect((await anonymous.post("/backend/players", { name: "Nora" })).status).toBe(201);
    expect((await request("POST", "/backend/auth/login", { body: { code: "x" } })).status).toBe(503);
  });

  it("needs a session for writes when accounts are on and only PONGHUB_AUTH_SECRET is set (#263)", async () => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    expect((await anonymous.post("/backend/players", { name: "Nora" })).status).toBe(401);
  });
});
