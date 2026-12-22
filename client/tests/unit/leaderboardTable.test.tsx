// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";
import type { LeaderboardRowData } from "@/lib/leaderboardRows";
import type { SeasonStatus } from "@/lib/seasonStatus";

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams("hideInactive=true"),
}));

afterEach(() => {
  cleanup();
  replace.mockReset();
  refresh.mockReset();
  document.cookie = "leaderboardShowAll=; path=/; max-age=0";
});

const NOW = Date.parse("2026-06-30T12:00:00Z");

function row(id: number, name: string, rank: number, rating: number, extra: Partial<LeaderboardRowData> = {}): LeaderboardRowData {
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
    lastPlayedAt: new Date(NOW).toISOString(),
    tournamentWinner: false,
    eloDelta7d: 0,
    recentForm: [],
    ...extra,
  };
}

function renderBoard(rows: LeaderboardRowData[], { hiddenCount = 0, seasonStatus = null as SeasonStatus | null, showAll = false } = {}) {
  return render(
    <LeaderboardClient
      tableRows={rows}
      hiddenCount={hiddenCount}
      seasonStatus={seasonStatus}
      leaderboardTotalsVisible={false}
      placementRulesActive={true}
      streakThreshold={3}
      lastPlayedCutoff={NOW - 14 * 86_400_000}
      seasonWinsByPlayerId={{}}
      showAllOnPhones={showAll}
    />,
  );
}

const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const rankCells = () => bodyRows().map((r) => within(r).getAllByRole("cell")[0].textContent);
/** A sortable header, found by its button: jsdom shows the phone label too, which browsers hide. */
const header = (name: string) => screen.getByRole("button", { name }).closest("th");
const names = () => bodyRows().map((r) => within(r).getAllByRole("link")[0].textContent);

describe("Leaderboard table", () => {
  it("shows each row's own rank, so ties share one and hidden players leave gaps", () => {
    renderBoard([row(1, "Ada", 1, 800), row(2, "Bo", 2, 764), row(3, "Cy", 2, 764), row(4, "Di", 7, 600)], {
      hiddenCount: 3,
    });
    expect(rankCells()).toEqual(["1", "2", "2", "7"]);
  });

  it("sorts by ELO by default and by a column when its header is pressed", async () => {
    const user = userEvent.setup();
    renderBoard([
      row(1, "Bo", 1, 800, { winRate: 0.4 }),
      row(2, "Ada", 2, 700, { winRate: 0.9 }),
      row(3, "Cy", 3, 600, { winRate: 0.6 }),
    ]);
    const elo = header("ELO");
    expect(elo).toHaveAttribute("aria-sort", "descending");

    await user.click(screen.getByRole("button", { name: "Win rate" }));
    expect(names()).toEqual(["Ada", "Cy", "Bo"]);
    expect(header("Win rate")).toHaveAttribute("aria-sort", "descending");
    expect(elo).not.toHaveAttribute("aria-sort");
    // Ranks stay the ELO ranks whatever the order.
    expect(rankCells()).toEqual(["2", "3", "1"]);

    await user.click(screen.getByRole("button", { name: "Player" }));
    expect(names()).toEqual(["Ada", "Bo", "Cy"]);
    expect(header("Player")).toHaveAttribute("aria-sort", "ascending");
  });

  it("labels the 7-day column in words", () => {
    renderBoard([row(1, "Ada", 1, 800)]);
    expect(header("7 days")).toHaveAttribute(
      "title",
      "ELO change over the last 7 days",
    );
  });

  it("shows the top 10 on phones until Show all", async () => {
    const user = userEvent.setup();
    renderBoard(Array.from({ length: 12 }, (_, i) => row(i + 1, `Player ${i + 1}`, i + 1, 900 - i)));
    const phoneHidden = () => bodyRows().filter((r) => r.className.includes("max-sm:hidden")).length;
    expect(phoneHidden()).toBe(2);

    const toggle = screen.getByRole("button", { name: "Show all 12 players" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(phoneHidden()).toBe(0);
    expect(screen.getByRole("button", { name: "Show top 10" })).toHaveAttribute("aria-expanded", "true");
  });

  it("renders every row on phones when the saved choice is Show all, and offers Show top 10", () => {
    renderBoard(Array.from({ length: 12 }, (_, i) => row(i + 1, `Player ${i + 1}`, i + 1, 900 - i)), { showAll: true });
    expect(bodyRows().filter((r) => r.className.includes("max-sm:hidden"))).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Show top 10" })).toHaveAttribute("aria-expanded", "true");
  });

  it("saves the choice in a cookie when Show all and Show top 10 are pressed", async () => {
    const user = userEvent.setup();
    Element.prototype.scrollIntoView = vi.fn();
    renderBoard(Array.from({ length: 12 }, (_, i) => row(i + 1, `Player ${i + 1}`, i + 1, 900 - i)));
    await user.click(screen.getByRole("button", { name: "Show all 12 players" }));
    expect(document.cookie).toContain("leaderboardShowAll=true");
    // The page's cached copy is refreshed too, so coming back to it shows the same choice.
    expect(refresh).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Show top 10" }));
    expect(document.cookie).toContain("leaderboardShowAll=false");
  });

  it("has no Show all button with 10 players or fewer", () => {
    renderBoard(Array.from({ length: 10 }, (_, i) => row(i + 1, `Player ${i + 1}`, i + 1, 900 - i)));
    expect(screen.queryByRole("button", { name: /^Show all/ })).not.toBeInTheDocument();
  });

  it("scrolls back to the table when the phone list collapses", async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderBoard(Array.from({ length: 12 }, (_, i) => row(i + 1, `Player ${i + 1}`, i + 1, 900 - i)));
    await user.click(screen.getByRole("button", { name: "Show all 12 players" }));
    expect(scrollIntoView).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Show top 10" }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole("table"));
  });

  it("names the display settings button as its menu is named, with a tooltip", () => {
    renderBoard([row(1, "Ada", 1, 800)]);
    expect(screen.getByRole("button", { name: "Display settings" })).toHaveAttribute("title", "Display settings");
  });

  it("links to how ratings work, saying it leaves for GitHub", () => {
    renderBoard([row(1, "Ada", 1, 800)]);
    expect(screen.getByRole("link", { name: "How ratings work (on GitHub)" })).toHaveAttribute(
      "href",
      "https://github.com/ape-dips/ponghub/blob/main/docs/how-it-works.md#elo-ratings",
    );
  });
});

describe("Leaderboard display settings", () => {
  it("says how many players the settings hide, and Show hidden clears them", async () => {
    const user = userEvent.setup();
    renderBoard([row(1, "Ada", 1, 800)], { hiddenCount: 3 });
    expect(screen.getByText(/players hidden/).textContent).toBe("3 players hidden");

    await user.click(screen.getByRole("button", { name: "Show hidden" }));
    expect(replace).toHaveBeenCalledWith("/?hideInactive=false&hidePlacement=false", { scroll: false });
  });

  it("says nothing with no player hidden", () => {
    renderBoard([row(1, "Ada", 1, 800)]);
    expect(screen.queryByText(/hidden/)).not.toBeInTheDocument();
  });

  it("says no players match, not that no matches exist, when everyone is hidden", () => {
    renderBoard([], { hiddenCount: 5 });
    expect(screen.getByText(/No players match the display settings/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show hidden" })).toBeInTheDocument();
    expect(screen.queryByText("No matches recorded yet.")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says no matches are recorded on an empty season", () => {
    renderBoard([]);
    expect(screen.getByText("No matches recorded yet.")).toBeInTheDocument();
  });
});

describe("Season status", () => {
  it("shows which season and the time left, as plain text", () => {
    renderBoard([row(1, "Ada", 1, 800)], { seasonStatus: { kind: "countdown", seasonNumber: 2, text: "10 days left" } });
    expect(screen.getByText("days left", { exact: false }).textContent).toBe("Season 2 · 10 days left");
  });

  it("names the winner of a finished season, linking to the Hall of Fame", () => {
    renderBoard([row(1, "Ada", 1, 800)], { seasonStatus: { kind: "complete", seasonNumber: 4, winnerName: "Kari" } });
    const winner = screen.getByRole("link", { name: "Winner: Kari" });
    expect(winner).toHaveAttribute("href", "/stats");
    expect(winner.parentElement?.textContent).toBe("Season 4 complete · Winner: Kari");
    expect(winner.className.split(/\s+/)).toEqual(expect.arrayContaining(["focus-visible:ring-2", "focus-visible:ring-ring"]));
  });
});
