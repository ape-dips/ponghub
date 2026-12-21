import { describe, expect, it, vi } from "vitest";
import { HTTP_METHODS, SHARED_SECRET, anonymous, login, request, routes } from "./harness/api";
import { join, signedUp, siteAdmin } from "./harness/leagues";
import { inLeague } from "./harness/leagueRoutes";
import { openPage } from "./harness/pages";
import { addPlayers } from "./harness/scenario";
import { seedLegacyMove, setMembership } from "./harness/seed";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// After the legacy league moved to a normal league (#413's script, #414): its
// old URLs lead to the new league, its old API answers 410, and it is gone from
// the league lists. Before the move, and with the accounts toggle off
// (production until the rollout), nothing changes.

const MOVED = "tromso1234ab";

const toggleOff = () => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
  resetFeatureToggleCache();
};

// The legacy league's pages at their old URLs and at /league/legacy, and where each leads after the move.
const OLD_PAGES: [string, string][] = [
  ["/history", "/history"],
  ["/match", "/match"],
  ["/match/voice", "/match/voice"],
  ["/matchup?a=1&b=2", "/matchup?a=1&b=2"],
  ["/players", "/players"],
  ["/players/compare?a=1", "/players/compare?a=1"],
  ["/players/insights", "/players/insights"],
  ["/stats", "/stats"],
  ["/tournament", "/tournament"],
  ["/tournament/t-7", "/tournament/t-7"],
  ["/tournament/t-7/display", "/tournament/t-7/display"],
  ["/league/legacy", ""],
  ["/league/legacy/players?view=list", "/players?view=list"],
  ["/league/legacy/settings/members", "/settings/members"],
];

// Pages that aren't the legacy league's: they never redirect.
const OTHER_PAGES = ["/", "/settings", "/settings/leagues", "/whats-new", `/league/${MOVED}`, `/league/${MOVED}/players`];

// The legacy league's API: every /backend/... route that has a twin under /backend/league/[league].
const legacyRoutes = routes.filter((route) =>
  routes.some((twin) => twin.pattern === route.pattern.replace(/^\/backend/, "/backend/league/[league]")),
);
const legacyCalls = legacyRoutes.flatMap((route) =>
  HTTP_METHODS.filter((method) => route.module[method]).map((method) => ({
    method,
    path: route.pattern.replace(/\[[^\]]+\]/g, "1"),
  })),
);

describe("the legacy league's pages", () => {
  it.each(OLD_PAGES)("%s leads to the same page in the moved league (308)", async (from, to) => {
    seedLegacyMove(MOVED);
    expect(await openPage(from)).toEqual({ status: 308, location: `/league/${MOVED}${to}` });
  });

  it.each(OTHER_PAGES)("%s isn't redirected after the move", async (path) => {
    seedLegacyMove(MOVED);
    expect(await openPage(path)).toEqual({ status: 200, location: null });
  });

  it.each(OLD_PAGES)("%s isn't redirected before the move", async (from) => {
    expect(await openPage(from)).toEqual({ status: 200, location: null });
  });

  it.each(OLD_PAGES)("%s isn't redirected while the move is still running", async (from) => {
    seedLegacyMove(MOVED, { finished: false });
    expect(await openPage(from)).toEqual({ status: 200, location: null });
  });

  it.each(OLD_PAGES)("%s isn't redirected with the accounts toggle off, even after a move", async (from) => {
    seedLegacyMove(MOVED);
    toggleOff();
    expect(await openPage(from)).toEqual({ status: 200, location: null });
  });
});

describe("the legacy league's API", () => {
  it("covers every legacy league route", () => {
    expect(legacyRoutes.map((r) => r.pattern).sort()).toEqual([
      "/backend/matches",
      "/backend/matches/[matchId]",
      "/backend/matchup",
      "/backend/players",
      "/backend/players/[playerId]",
      "/backend/players/[playerId]/matchups",
      "/backend/seasons",
      "/backend/seasons/current",
      "/backend/stats",
      "/backend/tournaments",
      "/backend/tournaments/[tournamentId]",
      "/backend/tournaments/[tournamentId]/matches/[matchId]",
      "/backend/voice",
      "/backend/voice/interpret",
    ]);
  });

  it.each(legacyCalls)("$method $path answers 410 after the move, naming the new league", async ({ method, path }) => {
    seedLegacyMove(MOVED);
    const { token } = await login();
    const res = await request<{ error?: string; league?: string }>(method, path, { token, body: method === "GET" ? undefined : {} });
    expect(res.status).toBe(410);
    expect(res.body).toEqual({ error: `This league has moved to /league/${MOVED}. Reload the page.`, league: MOVED });
  });

  it.each(legacyCalls)("$method /backend/league/legacy/... answers 410 after the move ($path)", async ({ method, path }) => {
    seedLegacyMove(MOVED);
    const res = await request<{ league?: string }>(method, path.replace(/^\/backend/, "/backend/league/legacy"), {
      body: method === "GET" ? undefined : {},
    });
    expect(res.status).toBe(410);
    expect(res.body.league).toBe(MOVED);
  });

  it("works as before the move, reads and writes", async () => {
    const api = await login();
    await addPlayers(api, "Ida", "Ola");
    expect((await anonymous.get<{ name: string }[]>("/backend/players")).body.map((p) => p.name)).toEqual(["Ida", "Ola"]);
    expect((await inLeague("legacy").get<{ name: string }[]>("/backend/players")).status).toBe(200);
  });

  it("works as before with the accounts toggle off, even after a move", async () => {
    seedLegacyMove(MOVED);
    toggleOff();
    const api = await login();
    await addPlayers(api, "Ida", "Ola");
    expect((await anonymous.get<{ name: string }[]>("/backend/players")).body.map((p) => p.name)).toEqual(["Ida", "Ola"]);
  });

  it("still serves the backup's export after the move", async () => {
    seedLegacyMove(MOVED);
    const api = await login();
    const res = await api.get<{ players?: unknown[] }>("/backend/admin/export");
    expect(res.status).toBe(200);
    expect(res.body.players).toEqual([]);
  });

  it("serves the moved league at its own id", async () => {
    seedLegacyMove(MOVED);
    expect((await inLeague(MOVED).get("/backend/seasons")).status).toBe(200);
  });
});

describe("the legacy league in the league lists", () => {
  const leagueIds = async () => {
    const res = await anonymous.get<{ leagues: { id: string }[] }>("/backend/leaderboard");
    return res.body.leagues.map((l) => l.id);
  };

  it("is joined with the shared code before the move", async () => {
    const nora = await signedUp({ email: "nora@nordlys.test", name: "Nora" });
    expect((await join(nora, SHARED_SECRET)).body).toMatchObject({ league: { leagueId: "legacy" } });
  });

  it("is on the combined Leaderboard and Site > Leagues before the move", async () => {
    const admin = await siteAdmin();
    expect(await leagueIds()).toEqual(["legacy"]);
    expect((await admin.get<{ leagues: { id: string }[] }>("/backend/leagues")).body.leagues.map((l) => l.id)).toEqual(["legacy"]);
  });

  it("is gone from the combined Leaderboard and Site > Leagues after the move", async () => {
    seedLegacyMove(MOVED);
    const admin = await siteAdmin();
    expect(await leagueIds()).toEqual([MOVED]);
    expect((await admin.get<{ leagues: { id: string }[] }>("/backend/leagues")).body.leagues.map((l) => l.id)).toEqual([MOVED]);
  });

  it("isn't joined with the shared code after the move; the moved league's code joins it", async () => {
    seedLegacyMove(MOVED);
    const nora = await signedUp({ email: "nora@nordlys.test", name: "Nora" });
    const shared = await join(nora, SHARED_SECRET);
    expect([shared.status, shared.body.error]).toEqual([400, "Wrong invite code"]);
    expect((await join(nora, "moved23code")).body).toMatchObject({ league: { leagueId: MOVED, name: "Tromsø" } });
  });

  it("isn't in the leagues of an account still listed in it after the move", async () => {
    const ida = await signedUp({ email: "ida@nordlys.test", name: "Ida" });
    const id = (await ida.session()).body.user!.id;
    setMembership(id, "legacy", "member");
    expect((await ida.session()).body.user?.memberships.map((m) => m.leagueId)).toEqual(["legacy"]);

    seedLegacyMove(MOVED);

    expect((await ida.session()).body.user?.memberships).toEqual([]);
  });
});
