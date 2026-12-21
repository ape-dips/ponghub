// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import InsightsSummary from "@/components/player-insights/InsightsSummary";
import HeadToHeadLedger from "@/components/player-insights/HeadToHeadLedger";
import EloHistoryPanel from "@/components/player-insights/EloHistoryPanel";
import type { PlayerInsights } from "@/lib/playerStats";
import { getRatingTier } from "@/lib/ratingTiers";
import { makePlayer } from "@/tests/fixtures/builders";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/players/insights",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

afterEach(cleanup);

const opponent = (opponentId: number, opponentName: string, wins: number, losses: number) => ({
  opponentId,
  opponentName,
  wins,
  losses,
  total: wins + losses,
  opponentWinRate: losses / (wins + losses),
  lastPlayedAt: null,
});

const insights = (overrides: Partial<PlayerInsights> = {}): PlayerInsights => ({
  player: makePlayer({ id: 1, name: "Aksel" }),
  totalMatches: 17,
  wins: 12,
  losses: 5,
  winRate: 12 / 17,
  currentRating: 512,
  bestRating: 530,
  worstRating: 400,
  dominators: [opponent(2, "Ola", 1, 5)],
  victims: [opponent(3, "Kari", 6, 0)],
  headToHead: [],
  eloHistory: [],
  recentPerformance: { wins: 3, losses: 1, matches: 4, winRate: 0.75 },
  uniqueOpponents: 4,
  longestWinStreak: { count: 0, start: null, end: null },
  dayOfWeekCounts: [],
  hourlyDistribution: [],
  ...overrides,
});

const tile = (label: string) => screen.getByText(label, { exact: true }).parentElement!;

describe("InsightsSummary", () => {
  const renderSummary = (data: PlayerInsights) =>
    render(<InsightsSummary insights={data} ratingTier={getRatingTier(data.currentRating)} totalsVisible />);

  it("writes records with an en dash and the last 7 days in full", () => {
    renderSummary(insights());
    expect(tile("Win rate")).toHaveTextContent("Last 7 days: 3–1");
    expect(tile("Match record")).toHaveTextContent("12–5");
  });

  it("says when the player has no matches in the last 7 days", () => {
    renderSummary(insights({ recentPerformance: { wins: 0, losses: 0, matches: 0, winRate: 0 } }));
    expect(tile("Win rate")).toHaveTextContent("No matches in the last 7 days");
  });

  it("describes nemesis and victim from the player's side, without 'you'", () => {
    renderSummary(insights());
    expect(tile("Nemesis")).toHaveTextContent("Won 1, lost 5");
    expect(tile("Favourite victim")).toHaveTextContent("Won 6, lost 0");
  });
});

describe("HeadToHeadLedger", () => {
  const renderLedger = () =>
    render(
      <HeadToHeadLedger
        playerId={1}
        entries={[{ opponentId: 2, opponentName: "Ola", wins: 2, losses: 1, total: 3, lastPlayedAt: null }]}
        initialSort="games"
        totalsVisible
        isLoading={false}
      />,
    );

  it("names the opponent link by the opponent, and the head-to-head link by both", () => {
    renderLedger();
    expect(screen.getByRole("link", { name: "Ola" })).toHaveAttribute("href", "/players/insights?player=2&sort=games");
    expect(screen.getByRole("link", { name: "H2H: full head-to-head with Ola" })).toHaveAttribute("href", "/matchup?a=1&b=2");
  });

  it("shows a focus ring on the sort buttons and both links", () => {
    renderLedger();
    const focusables = [
      screen.getByRole("button", { name: /matches/i }),
      screen.getByRole("link", { name: "Ola" }),
      screen.getByRole("link", { name: "H2H: full head-to-head with Ola" }),
    ];
    for (const element of focusables) {
      expect(element).toHaveClass("focus-visible:ring-2", "focus-visible:ring-ring");
    }
  });
});

describe("EloHistoryPanel", () => {
  const point = (matchId: number, playedAt: string, rating: number, result: "initial" | "win" | "loss") => ({
    matchId,
    playedAt,
    rating,
    opponentId: result === "initial" ? null : 2,
    opponentName: result === "initial" ? null : "Ola",
    result,
    score: null,
  });

  it("says there are no matches yet, once, when the player has none", () => {
    render(<EloHistoryPanel history={[point(0, "2026-01-01T10:00:00Z", 400, "initial")]} isMounted />);
    const panel = screen.getByRole("region", { name: "ELO history" });
    expect(panel).toHaveTextContent("No matches recorded yet.");
    expect(panel).not.toHaveTextContent("Record a match");
  });

  it("says the period has no matches when the filter leaves none", () => {
    const old = [point(0, "2020-01-01T10:00:00Z", 400, "initial"), point(1, "2020-01-02T10:00:00Z", 420, "win")];
    render(<EloHistoryPanel history={old} isMounted />);
    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(screen.getByRole("region", { name: "ELO history" })).toHaveTextContent("No matches in this period.");
  });
});
