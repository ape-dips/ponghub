// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import InsightsSummary from "@/components/player-insights/InsightsSummary";
import HeadToHeadLedger from "@/components/player-insights/HeadToHeadLedger";
import EloHistoryPanel from "@/components/player-insights/EloHistoryPanel";
import ActivityPanels from "@/components/player-insights/ActivityPanels";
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
    const old = [
      point(0, "2020-01-01T10:00:00Z", 400, "initial"),
      point(1, "2020-01-02T10:00:00Z", 420, "win"),
      point(2, "2020-01-03T10:00:00Z", 405, "loss"),
    ];
    render(<EloHistoryPanel history={old} isMounted />);
    fireEvent.click(screen.getByRole("radio", { name: "Month" }));
    expect(screen.getByRole("region", { name: "ELO history" })).toHaveTextContent("No matches in this period.");
  });

  const twoMatches = [
    point(0, "2020-01-01T10:00:00Z", 400, "initial"),
    point(1, "2020-01-02T10:00:00Z", 420, "win"),
    point(2, "2020-01-03T10:00:00Z", 405, "loss"),
  ];

  it("offers the filters as two labelled radio groups, the defaults checked", () => {
    render(<EloHistoryPanel history={twoMatches} isMounted />);
    const lastMatches = screen.getByRole("radiogroup", { name: "Last matches" });
    const period = screen.getByRole("radiogroup", { name: "Period" });
    expect(within(lastMatches).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["10", "20", "50", "All"]);
    expect(within(period).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Day", "Week", "Month", "All"]);
    expect(within(lastMatches).getByRole("radio", { name: "20" })).toBeChecked();
    expect(within(period).getByRole("radio", { name: "All" })).toBeChecked();
  });

  it("makes each radio group one Tab stop, not each radio (Radix roving focus)", () => {
    render(<EloHistoryPanel history={twoMatches} isMounted />);
    expect(screen.getAllByRole("radiogroup").map((group) => group.tabIndex)).toEqual([0, 0]);
    expect(screen.getAllByRole("radio").filter((radio) => radio.tabIndex === 0)).toEqual([]);
  });

  it("checks the radio that is picked, and only that one", () => {
    render(<EloHistoryPanel history={twoMatches} isMounted />);
    const lastMatches = screen.getByRole("radiogroup", { name: "Last matches" });
    fireEvent.click(within(lastMatches).getByRole("radio", { name: "10" }));
    expect(within(lastMatches).getByRole("radio", { name: "10" })).toBeChecked();
    expect(within(lastMatches).getByRole("radio", { name: "20" })).not.toBeChecked();
  });

  it("shows no filters for a player with one match: there is nothing to filter", () => {
    render(<EloHistoryPanel history={twoMatches.slice(0, 2)} isMounted />);
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  });

  it("shows no filters for a player with no matches", () => {
    render(<EloHistoryPanel history={twoMatches.slice(0, 1)} isMounted />);
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  });
});

describe("ActivityPanels", () => {
  const withMatches = (totalMatches: number) =>
    insights({
      totalMatches,
      dayOfWeekCounts: totalMatches > 0 ? [{ day: 1, count: totalMatches }] : [],
      hourlyDistribution: totalMatches > 0 ? [{ hour: 12, count: totalMatches }] : [],
    });

  it("shows both charts from the second match", () => {
    render(<ActivityPanels insights={withMatches(2)} isMounted />);
    expect(screen.getByRole("region", { name: "Matches by weekday" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Matches by hour" })).toBeInTheDocument();
  });

  it("replaces the charts with one sentence saying why for a player with one match", () => {
    const { container } = render(<ActivityPanels insights={withMatches(1)} isMounted />);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(container).toHaveTextContent(/^Filters and the weekday and hour charts show from 2 matches\.$/);
  });

  it("shows nothing for a player with no matches: the ELO history already says so", () => {
    const { container } = render(<ActivityPanels insights={withMatches(0)} isMounted />);
    expect(container).toBeEmptyDOMElement();
  });
});
