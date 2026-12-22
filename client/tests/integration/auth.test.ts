import { beforeAll, describe, expect, it, vi } from "vitest";
import { HTTP_METHODS, SHARED_SECRET, anonymous, authedClient, login, request, routes } from "./harness/api";
import { legacyAdmin, legacyMember, outsider, siteAdminOnly } from "./harness/roles";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Better Auth's catch-all (#353) is swept too, and answers only once its tables exist.
beforeAll(migrateAuthDatabase);

// Every route x method the app exports, with dynamic segments filled in. The
// league segment (#265, #323) gets a league that exists, the legacy one (id
// "legacy"), so the role checks are reached instead of a 404 for an unknown league.
const endpoints = routes.flatMap((route) =>
  HTTP_METHODS.filter((method) => route.module[method]).map((method) => ({
    method,
    path: route.pattern.replace("[league]", "legacy").replace(/\[[^\]]+\]/g, "1"),
    label: `${method} ${route.pattern}`,
  })),
);

// A league route's twin in the league-scoped tree: /backend/x -> /backend/league/[league]/x.
const LEAGUE_TREE = "/backend/league/[league]/";
const leagueTwin = (label: string) => label.replace(" /backend/", ` ${LEAGUE_TREE}`);
const withLeagueTwins = (labels: string[]) => [...labels, ...labels.map(leagueTwin)];
const inLeagueTree = (label: string) => label.includes(` ${LEAGUE_TREE}`);

// Writes that are reachable without a token. Keep this list short and
// justified; anything not here must reject anonymous callers.
// They're how you get a session or a token in the first place.
const PUBLIC_WRITES = new Set([
  "POST /backend/auth/login",
  // Better Auth (#353): sign-up, sign-in, sign-out and the verification email. It checks
  // the Origin of every write itself and limits sign-up and sign-in per client IP
  // (betterAuthEmail.test.ts); the endpoints we don't use answer 404. Listing and
  // disconnecting your sign-in methods (#361) need a session (signInMethods.test.ts),
  // and so does deleting your account (#433), with the password or a fresh session
  // (deleteAccount.test.ts).
  "POST /backend/auth/[...all]",
]);
// Reads that need a token.
const PRIVATE_READS = new Set(["GET /backend/admin/export"]);
// Reads that need a session (#264): a league's invite code and member list are for
// its admins. They answer 404 while the toggle is off, and check their own rules
// (leagueInvite.test.ts, leagueMembers.test.ts).
const LEAGUE_ADMIN_READS = new Set(["GET /backend/leagues/[league]/invite", "GET /backend/leagues/[league]/members"]);
// Reads about your own account (#324): your data as a download. A session, nothing else.
// And what the settings pages show of it (#325).
const ACCOUNT_READS = new Set(["GET /backend/auth/me/export", "GET /backend/auth/me"]);
// The site admin pages' routes (#324), reads and writes: the stored site admins and
// the account picker. They need a session whose user is a site admin, whatever
// their role in any league, so they're a class of their own rather than league writes
// (siteAdmins.test.ts checks the rest: env admins, 404s, 409s).
const SITE_ADMIN_ROUTES = new Set([
  "GET /backend/admin/site-admins",
  "POST /backend/admin/site-admins",
  "DELETE /backend/admin/site-admins/[userId]",
  "GET /backend/admin/accounts",
  // Every league, for Site > Leagues (#325).
  "GET /backend/leagues",
  // Deleting a league (#326): never its own admins (leagueSettings.test.ts).
  "DELETE /backend/leagues/[league]",
]);

// Every other write is classified by the least role that may make it in a league
// (#263, lib/server/accounts/permissions.ts). A new write route fails the
// sweep until it is put in exactly one of these, deliberately.
// Each league write exists twice, at /backend/... (the legacy league) and at
// /backend/league/[league]/... (#265), with the same level in both.
const MEMBER_WRITES = new Set([
  ...withLeagueTwins([
    "POST /backend/matches",
    "PUT /backend/matches/[matchId]",
    "PUT /backend/tournaments/[tournamentId]/matches/[matchId]",
  ]),
  // Recording by voice proposes a match (saving is POST /backend/matches), and costs an Azure call.
  ...withLeagueTwins(["POST /backend/voice", "POST /backend/voice/interpret"]),
  // Local-only clip collection: the legacy league only, no league-tree twin.
  "POST /backend/voice/collect",
]);
const ADMIN_WRITES = new Set(
  withLeagueTwins([
    "DELETE /backend/matches/[matchId]",
    "POST /backend/players",
    "PUT /backend/players/[playerId]",
    "DELETE /backend/players/[playerId]",
    "POST /backend/tournaments",
    "PATCH /backend/tournaments/[tournamentId]",
    "DELETE /backend/tournaments/[tournamentId]",
  ]),
);
// Writes about accounts and the league registry rather than one league's data.
// They need a session and check their own rules (leagues.test.ts, leagueJoin.test.ts,
// and for managing a league, leagueInvite.test.ts and leagueMembers.test.ts, #264).
const ACCOUNT_WRITES = new Set([
  "POST /backend/leagues",
  "POST /backend/leagues/join",
  "POST /backend/leagues/[league]/invite",
  // Renaming a league (#326): its admins and site admins (leagueSettings.test.ts).
  "PATCH /backend/leagues/[league]",
  "PUT /backend/leagues/[league]/members/[userId]",
  // Linking a member to a player (#332): league admins and site admins (playerLinks.test.ts).
  "PUT /backend/leagues/[league]/members/[userId]/player",
  "POST /backend/leagues/[league]/members/[userId]/player",
  // Unlinking it (#343), the same checks.
  "DELETE /backend/leagues/[league]/members/[userId]/player",
  "DELETE /backend/leagues/[league]/members/[userId]",
  // Your own account (#324): rename (accountSelfService.test.ts). Your sign-in
  // methods (#361) and deleting the account (#433) are Better Auth's, in the
  // catch-all above (signInMethods.test.ts, deleteAccount.test.ts).
  "PATCH /backend/auth/me",
]);
const SITE_ADMIN_WRITES = new Set([...SITE_ADMIN_ROUTES].filter((label) => !label.startsWith("GET ")));

const writes = endpoints.filter((e) => e.method !== "GET" && !PUBLIC_WRITES.has(e.label));
const privateReads = endpoints.filter((e) => PRIVATE_READS.has(e.label));
const sessionReadLabels = new Set([...LEAGUE_ADMIN_READS, ...ACCOUNT_READS, ...SITE_ADMIN_ROUTES]);
const sessionReads = endpoints.filter((e) => e.method === "GET" && sessionReadLabels.has(e.label));
const siteAdminRoutes = endpoints.filter((e) => SITE_ADMIN_ROUTES.has(e.label));
const publicReads = endpoints.filter(
  (e) => e.method === "GET" && !PRIVATE_READS.has(e.label) && !sessionReadLabels.has(e.label),
);
const memberWrites = writes.filter((e) => MEMBER_WRITES.has(e.label));
const adminWrites = writes.filter((e) => ADMIN_WRITES.has(e.label));
const leagueWrites = [...memberWrites, ...adminWrites];
const legacyLeagueWrites = leagueWrites.filter((e) => !inLeagueTree(e.label));
const leagueTree = endpoints.filter((e) => inLeagueTree(e.label));
// The league routes: everything at /backend/... with a twin in the league tree.
const allLabels = new Set(endpoints.map((e) => e.label));
const leagueRoutes = endpoints.filter((e) => !inLeagueTree(e.label) && allLabels.has(leagueTwin(e.label)));

describe("auth sweep over every route", () => {
  it("discovers the routes", () => {
    expect(writes.length).toBeGreaterThanOrEqual(8);
    expect(publicReads.length).toBeGreaterThanOrEqual(8);
  });

  it("mirrors every league route, read or write, in the league tree", () => {
    expect(leagueTree.map((e) => e.label).sort()).toEqual(leagueRoutes.map((e) => leagueTwin(e.label)).sort());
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
        "POST /backend/voice",
        "POST /backend/voice/interpret",
      ].sort(),
    );
  });

  it.each([...writes, ...privateReads, ...sessionReads])("$label rejects requests without a token", async ({ method, path }) => {
    const res = await request(method, path, { body: {} });
    expect(res.status).toBe(401);
  });

  it.each([...writes, ...privateReads, ...sessionReads])("$label rejects a forged token", async ({ method, path }) => {
    const res = await request(method, path, { body: {}, token: "eyJ0eXBlIjoic2Vzc2lvbiJ9.forged" });
    expect(res.status).toBe(401);
  });

  it.each(writes)("$label is classified as exactly one of member, admin, account or site admin writes", ({ label }) => {
    const sets = [MEMBER_WRITES, ADMIN_WRITES, ACCOUNT_WRITES, SITE_ADMIN_WRITES].filter((set) => set.has(label));
    expect(sets).toHaveLength(1);
  });

  it("classifies only routes that exist", () => {
    const labels = new Set(endpoints.map((e) => e.label));
    const listed = [
      ...PUBLIC_WRITES,
      ...PRIVATE_READS,
      ...LEAGUE_ADMIN_READS,
      ...ACCOUNT_READS,
      ...SITE_ADMIN_ROUTES,
      ...MEMBER_WRITES,
      ...ADMIN_WRITES,
      ...ACCOUNT_WRITES,
    ];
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
describe("roles on every league write", () => {
  it.each(adminWrites)("$label refuses a member with 403", async ({ method, path }) => {
    const res = await (await legacyMember()).send(method, path, {});
    expect(res.status).toBe(403);
  });

  it.each(memberWrites)("$label lets a member through", async ({ method, path }) => {
    const res = await (await legacyMember()).send(method, path, {});
    expect([401, 403]).not.toContain(res.status);
  });

  it.each(leagueWrites)("$label lets a league admin through", async ({ method, path }) => {
    const res = await (await legacyAdmin()).send(method, path, {});
    expect([401, 403]).not.toContain(res.status);
  });

  it.each(leagueWrites)("$label lets a site admin through without a membership", async ({ method, path }) => {
    const res = await (await siteAdminOnly()).send(method, path, {});
    expect([401, 403]).not.toContain(res.status);
  });

  it.each(leagueWrites)("$label refuses a signed-in user in no league with 403", async ({ method, path }) => {
    const res = await (await outsider()).send(method, path, {});
    expect(res.status).toBe(403);
  });

  it.each(privateReads)("$label is for site admins only", async ({ method, path }) => {
    expect((await (await legacyMember()).send(method, path)).status).toBe(403);
    expect((await (await legacyAdmin()).send(method, path)).status).toBe(403);
    expect((await (await siteAdminOnly()).send(method, path)).status).toBe(200);
  });

  // A site admin's POST {} is a 400 and DELETE .../1 a 404: past the role check.
  it.each(siteAdminRoutes)("$label is for site admins only, never a league role", async ({ method, path }) => {
    expect((await (await legacyMember()).send(method, path, {})).status).toBe(403);
    expect((await (await legacyAdmin()).send(method, path, {})).status).toBe(403);
    expect((await (await outsider()).send(method, path, {})).status).toBe(403);
    expect([401, 403]).not.toContain((await (await siteAdminOnly()).send(method, path, {})).status);
  });
});

// Production today: the toggle off must leave auth exactly as it was before
// accounts. The account writes and the league tree (#265) don't exist then
// (404, accounts.test.ts and below), so the checks after that are for /backend/....
describe("with the accounts toggle off", () => {
  const toggleOff = () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
  };

  it.each(leagueTree)("$label answers 404, with or without the shared-code token", async ({ method, path }) => {
    const api = await login();
    toggleOff();
    expect((await request(method, path, { body: {} })).status).toBe(404);
    expect((await request(method, path, { body: {}, token: api.token })).status).toBe(404);
  });

  it.each([...legacyLeagueWrites, ...privateReads])("$label rejects requests without a token", async ({ method, path }) => {
    toggleOff();
    expect((await request(method, path, { body: {} })).status).toBe(401);
  });

  it.each([...legacyLeagueWrites, ...privateReads])("$label rejects a forged token", async ({ method, path }) => {
    toggleOff();
    const res = await request(method, path, { body: {}, token: "eyJ0eXBlIjoic2Vzc2lvbiJ9.forged" });
    expect(res.status).toBe(401);
  });

  it.each([...legacyLeagueWrites, ...privateReads])("$label ignores a site admin's session cookie: 401", async ({ method, path }) => {
    const hilde = await siteAdminOnly();
    toggleOff();
    expect((await hilde.send(method, path, {})).status).toBe(401);
  });

  it.each([...legacyLeagueWrites, ...privateReads])("$label accepts the shared-code token, never with 403", async ({ method, path }) => {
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
