// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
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
    { league: leagues[0], rows: tromso },
    { league: leagues[1], rows: oslo },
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

afterEach(() => {
  cleanup();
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
});
