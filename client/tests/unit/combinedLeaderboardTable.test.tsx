// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";
import { getRatingTier } from "@/lib/ratingTiers";
import { leaderboardRowKey, type CombinedLeague, type LeaderboardRowData } from "@/lib/leaderboardRows";

// The combined Leaderboard's table (#333): the league's table with a League
// column, each player linked inside their own league.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const NOW = Date.parse("2026-06-30T12:00:00Z");
const TROMSO = { id: "legacy", name: "Tromsø" };
const HARSTAD = { id: "harstad1", name: "Harstad" };
const LEAGUES: CombinedLeague[] = [
  { ...TROMSO, mmrConfig: null },
  { ...HARSTAD, mmrConfig: null },
];

function row(id: number, name: string, rank: number, rating: number, league?: { id: string; name: string }): LeaderboardRowData {
  return {
    id,
    name,
    rank,
    rating,
    played: 10,
    wins: 7,
    losses: 3,
    uniqueOpponents: 5,
    winRate: 0.7,
    currentWinStreak: 0,
    lastPlayedAt: new Date(NOW).toISOString(),
    tournamentWinner: false,
    eloDelta7d: 0,
    recentForm: [],
    league,
  };
}

function renderBoard(rows: LeaderboardRowData[], combined: { leagues?: CombinedLeague[]; seasonWins?: Record<string, number[]> } = {}) {
  return render(
    <LeaderboardClient
      tableRows={rows}
      hiddenCount={0}
      seasonStatus={null}
      note={combined.leagues ? "Ratings are per league, so ranks across leagues don't compare." : undefined}
      leaderboardTotalsVisible={false}
      placementRulesActive={true}
      streakThreshold={3}
      lastPlayedCutoff={NOW - 14 * 86_400_000}
      seasonWinsByPlayerId={combined.seasonWins ?? {}}
      leagues={combined.leagues}
    />,
  );
}

const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("combined Leaderboard table", () => {
  it("adds a League column linking to each player's league, and links players inside it", () => {
    renderBoard([row(1, "Ada", 1, 800, HARSTAD), row(1, "Bo", 2, 700, TROMSO)], { leagues: LEAGUES });
    expect(screen.getByRole("columnheader", { name: "League" })).toBeInTheDocument();
    const [ada, bo] = bodyRows();
    expect(within(ada).getByRole("link", { name: "Harstad" })).toHaveAttribute("href", "/league/harstad1");
    expect(within(ada).getByRole("link", { name: "Ada" })).toHaveAttribute("href", "/league/harstad1/players/insights?player=1");
    expect(within(bo).getByRole("link", { name: "Tromsø" })).toHaveAttribute("href", "/league/legacy");
    expect(within(bo).getByRole("link", { name: "Bo" })).toHaveAttribute("href", "/league/legacy/players/insights?player=1");
  });

  it("names the league first under the player until the League column shows, in place of the tier", () => {
    renderBoard([row(1, "Ada", 1, 800, HARSTAD)], { leagues: LEAGUES });
    const [ada] = bodyRows();
    // A long league name truncates before the record does, and keeps its full name in a tooltip.
    const league = within(ada).getByText("Harstad", { selector: "p > span" });
    expect(league).toHaveAttribute("title", "Harstad");
    expect(league).toHaveClass("shrink-0", "truncate");
    expect(league.parentElement).toHaveClass("lg:hidden");
    expect(league.parentElement?.textContent).toBe("Harstad· 7W 3L7 wins, 3 losses · 70%");
    expect(screen.getByRole("columnheader", { name: "League" })).toHaveClass("hidden", "lg:table-cell");
    // The tier stays for screen readers only ("<tier> tier"), no longer as visible text.
    expect(within(ada).queryByText(getRatingTier(800).label, { exact: true })).not.toBeInTheDocument();
    expect(within(ada).getByText(`${getRatingTier(800).label} tier`)).toHaveClass("sr-only");
  });

  it("gives season wins to the right league's player when ids repeat across leagues", () => {
    const harstadAda = row(1, "Ada", 1, 800, HARSTAD);
    renderBoard([harstadAda, row(1, "Bo", 2, 700, TROMSO)], {
      leagues: LEAGUES,
      seasonWins: { [leaderboardRowKey(harstadAda)]: [2] },
    });
    const [ada, bo] = bodyRows();
    expect(within(ada).getByText("Season 2 winner")).toBeInTheDocument();
    expect(within(bo).queryByText(/winner/)).not.toBeInTheDocument();
  });

  it("says ranks across leagues do not compare, in place of the season's status", () => {
    renderBoard([row(1, "Ada", 1, 800, HARSTAD)], { leagues: LEAGUES });
    expect(screen.getByText("Ratings are per league, so ranks across leagues don't compare.")).toBeInTheDocument();
  });

  it("has no League column on a league's own Leaderboard", () => {
    renderBoard([row(1, "Ada", 1, 800)]);
    expect(screen.queryByRole("columnheader", { name: "League" })).not.toBeInTheDocument();
    expect(within(bodyRows()[0]).getByRole("link", { name: "Ada" })).toHaveAttribute("href", "/players/insights?player=1");
  });
});

describe("leaderboardRowKey", () => {
  it("adds the league to the player id on the combined Leaderboard", () => {
    expect(leaderboardRowKey({ id: 4, league: HARSTAD })).toBe("harstad1/4");
    expect(leaderboardRowKey({ id: 4 })).toBe("4");
  });
});
