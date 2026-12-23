// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { AccountUser } from "@/components/auth/accountApi";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import type { LeaderboardRowData } from "@/lib/leaderboardRows";
import type { CombinedLeaderboard as Combined } from "@/lib/server/combinedLeaderboard";
import CombinedLeaderboard from "@/app/(leaderboard)/CombinedLeaderboard";

// `/` with the accounts toggle on: today's one table with the note while the
// groupedLeaderboard toggle is off, one section per league with its own ranks
// when it's on (#426).

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/league/JoinLeaguePrompt", () => ({ default: () => null }));

// The session: who is signed in, and so which leagues they are in (#476). The browser
// has it once its status is "ready"; the server read it while rendering the page.
let signedIn: AccountUser | null = null;
let sessionStatus: "loading" | "ready" = "ready";
let serverMemberships: { leagueId: string; playerId?: number }[] | null = null;
vi.mock("@/components/auth/AccountContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/auth/AccountContext")>()),
  useSignedInUser: () => signedIn,
  useSessionStatus: () => sessionStatus,
}));
vi.mock("@/lib/server/accounts/pageSession", () => ({ pageMemberships: async () => serverMemberships }));

function userIn(...memberships: AccountUser["memberships"]): AccountUser {
  return { id: "u1", name: "Ola", email: "ola@example.com", siteAdmin: false, memberships } as AccountUser;
}

const TROMSO = { id: "legacy", name: "Tromsø" };
const OSLO = { id: "oslo1", name: "Oslo" };

function row(id: number, name: string, rank: number, rating: number, league: { id: string; name: string }): LeaderboardRowData {
  return {
    id,
    name,
    rank,
    rating,
    played: 10,
    wins: 5,
    losses: 5,
    uniqueOpponents: 5,
    winRate: 0.5,
    currentWinStreak: 0,
    lastPlayedAt: "2026-12-20T12:00:00Z",
    tournamentWinner: false,
    eloDelta7d: 0,
    recentForm: [],
    league,
  };
}

// Tromsø: Ida 900, Ola 700. Oslo: Nora 800, Emil 600.
const tromso = [row(1, "Ida", 1, 900, TROMSO), row(2, "Ola", 2, 700, TROMSO)];
const oslo = [row(1, "Nora", 1, 800, OSLO), row(2, "Emil", 2, 600, OSLO)];
const leagues = [
  { ...TROMSO, mmrConfig: null },
  { ...OSLO, mmrConfig: null },
];
const combined: Combined = {
  rows: [
    { ...tromso[0], rank: 1 },
    { ...oslo[0], rank: 2 },
    { ...tromso[1], rank: 3 },
    { ...oslo[1], rank: 4 },
  ],
  leagues,
  boards: [
    { league: leagues[0], rows: tromso, seasonStatus: null },
    { league: leagues[1], rows: oslo, seasonStatus: { kind: "countdown", seasonNumber: 2, text: "10 days left" } },
  ],
  seasonWins: {},
};

vi.mock("@/lib/server/combinedLeaderboard", () => ({ combinedLeaderboard: async () => combined }));
vi.mock("@/app/(leaderboard)/displaySettings", () => ({
  leaderboardDisplay: async () => ({
    filters: { hideInactive: false, hidePlacement: false },
    showAllOnPhones: false,
    placementRulesActive: true,
    leaderboardTotalsVisible: false,
    streakThreshold: 3,
    lastPlayedCutoff: 0,
  }),
}));

// Your pinned row bar (#410) measures the table; jsdom has no ResizeObserver.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

afterEach(() => {
  cleanup();
  signedIn = null;
  sessionStatus = "ready";
  serverMemberships = null;
  vi.unstubAllEnvs();
  resetFeatureToggleCache();
});

async function renderPage(grouped: string | undefined) {
  if (grouped !== undefined) vi.stubEnv("NEXT_PUBLIC_TOGGLE_GROUPED_LEADERBOARD", grouped);
  resetFeatureToggleCache();
  render(await CombinedLeaderboard({}));
}

const names = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((tr) => [within(tr).getAllByRole("cell")[0].textContent, within(tr).getAllByRole("link")[0].textContent]);

describe("the combined Leaderboard page", () => {
  it("is today's one table with the note while the toggle is unset", async () => {
    await renderPage(undefined);
    expect(screen.getByText("Ratings are per league, so ranks across leagues don't compare.")).toBeInTheDocument();
    const tables = screen.getAllByRole("table");
    expect(tables).toHaveLength(1);
    expect(within(tables[0]).getByRole("columnheader", { name: "League" })).toBeInTheDocument();
    expect(names(tables[0])).toEqual([
      ["1", "Ida"],
      ["2", "Nora"],
      ["3", "Ola"],
      ["4", "Emil"],
    ]);
  });

  it("stays one table with the toggle off", async () => {
    await renderPage("false");
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(screen.queryByRole("heading", { level: 2, name: "Oslo" })).not.toBeInTheDocument();
  });

  it("has a section per league with its own ranks and a link to its Leaderboard when the toggle is on", async () => {
    await renderPage("true");
    expect(screen.queryByText("Ratings are per league, so ranks across leagues don't compare.")).not.toBeInTheDocument();
    const sections = [TROMSO, OSLO].map((league) => screen.getByRole("region", { name: league.name }));
    expect(sections.map((section) => names(within(section).getByRole("table")))).toEqual([
      [
        ["1", "Ida"],
        ["2", "Ola"],
      ],
      [
        ["1", "Nora"],
        ["2", "Emil"],
      ],
    ]);
    expect(within(sections[1]).getByRole("link", { name: "Oslo" })).toHaveAttribute("href", "/league/oslo1");
    expect(screen.queryByRole("columnheader", { name: "League" })).not.toBeInTheDocument();
    // Two players each: no Show all.
    expect(screen.queryByRole("link", { name: /^Show all/ })).not.toBeInTheDocument();
  });

  describe("with the toggle on, and who is signed in", () => {
    const sectionNames = () => screen.queryAllByRole("region").map((r) => r.getAttribute("aria-label") ?? r.getAttribute("aria-labelledby"));

    it("shows every league signed out", async () => {
      await renderPage("true");
      expect(screen.getAllByRole("table")).toHaveLength(2);
      expect(screen.getByRole("link", { name: "Tromsø" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Oslo" })).toBeInTheDocument();
    });

    it("shows every league to someone signed in but in none", async () => {
      signedIn = userIn();
      await renderPage("true");
      expect(screen.getAllByRole("table")).toHaveLength(2);
    });

    it("shows only your leagues to someone in two of three", async () => {
      signedIn = userIn(
        { leagueId: "oslo1", name: "Oslo", role: "member", playerId: 1 },
        { leagueId: "legacy", name: "Tromsø", role: "member" },
      );
      await renderPage("true");
      expect(screen.getAllByRole("table")).toHaveLength(2);
      expect(sectionNames()).toHaveLength(2);
    });

    it("has only your league in the first render, from the server's session, before the browser's has loaded", async () => {
      sessionStatus = "loading";
      serverMemberships = [{ leagueId: "oslo1", playerId: 1 }];
      await renderPage("true");
      expect(screen.getByTestId("league-name")).toHaveTextContent("Oslo");
      expect(screen.getAllByRole("table")).toHaveLength(1);
      expect(screen.queryByRole("link", { name: "Tromsø" })).not.toBeInTheDocument();
    });

    it("shows every league on the first render when the server saw nobody signed in", async () => {
      sessionStatus = "loading";
      await renderPage("true");
      expect(screen.getAllByRole("table")).toHaveLength(2);
    });

    it("goes by the browser's session once it has loaded: signing out shows every league again", async () => {
      serverMemberships = [{ leagueId: "oslo1", playerId: 1 }];
      await renderPage("true");
      expect(screen.getAllByRole("table")).toHaveLength(2);
    });

    it("shows the full Leaderboard of the one league you're in, named, without a card or Show all", async () => {
      signedIn = userIn({ leagueId: "oslo1", name: "Oslo", role: "member", playerId: 2 });
      await renderPage("true");
      expect(screen.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeInTheDocument();
      expect(screen.getByTestId("league-name")).toHaveTextContent("Oslo");
      const tables = screen.getAllByRole("table");
      expect(tables).toHaveLength(1);
      expect(names(tables[0])).toEqual([
        ["1", "Nora"],
        ["2", "Emil"],
      ]);
      expect(screen.queryByRole("columnheader", { name: "League" })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Tromsø" })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /^Show all/ })).not.toBeInTheDocument();
      // Oslo's season line, and your row.
      expect(screen.getByText(/^Season/)).toHaveTextContent("Season 2 · 10 days left");
      expect(within(tables[0]).getAllByRole("row")[2]).toHaveAttribute("aria-current", "true");
      // The players link into their own league.
      expect(within(tables[0]).getByRole("link", { name: "Nora" })).toHaveAttribute("href", "/league/oslo1/players/insights?player=1");
    });

    it("shows all of a long league, not its top 5", async () => {
      const long = Array.from({ length: 8 }, (_, i) => row(i + 1, `Spiller ${i + 1}`, i + 1, 900 - i, OSLO));
      combined.boards[1] = { ...combined.boards[1], rows: long };
      signedIn = userIn({ leagueId: "oslo1", name: "Oslo", role: "member" });
      await renderPage("true");
      expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(9);
      combined.boards[1] = { ...combined.boards[1], rows: oslo };
    });

    it("shows the one league that exists to everyone", async () => {
      const both = combined.boards;
      combined.boards = [both[0]];
      await renderPage("true");
      expect(screen.getByTestId("league-name")).toHaveTextContent("Tromsø");
      expect(screen.getAllByRole("table")).toHaveLength(1);
      combined.boards = both;
    });
  });
});
