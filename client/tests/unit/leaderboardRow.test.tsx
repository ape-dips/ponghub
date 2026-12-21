// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import LeaderboardRow from "@/components/leaderboard/LeaderboardRow";
import type { LeaderboardRowData } from "@/components/leaderboard/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

afterEach(cleanup);

const row = (overrides: Partial<LeaderboardRowData> = {}): LeaderboardRowData => ({
  id: 7,
  rank: 1,
  name: "Aksel",
  played: 5,
  wins: 3,
  losses: 2,
  rating: 512,
  uniqueOpponents: 3,
  winRate: 0.6,
  currentWinStreak: 4,
  lastPlayedAt: null,
  tournamentWinner: false,
  eloDelta7d: 0,
  recentForm: [true, false, true, true, false],
  ...overrides,
});

const renderRow = (data: LeaderboardRowData, onHotStreak = false) =>
  render(
    <table>
      <tbody>
        <LeaderboardRow row={data} onHotStreak={onHotStreak} seasonWins={[]} totalsVisible />
      </tbody>
    </table>,
  );

describe("LeaderboardRow form (#310, WCAG 1.4.1)", () => {
  it("tells wins from losses by shape: a filled dot for a win, a hollow ring for a loss", () => {
    renderRow(row());
    const form = screen.getByRole("img", { name: "Last 5: W L W W L" });
    const dots = [...form.querySelectorAll("[data-result]")];
    expect(dots.map((d) => d.getAttribute("data-result"))).toEqual(["win", "loss", "win", "win", "loss"]);
    for (const dot of dots) {
      const cls = dot.className.split(/\s+/);
      if (dot.getAttribute("data-result") === "win") {
        expect(cls).toContain("bg-win");
        expect(cls.some((c) => c.startsWith("border"))).toBe(false);
      } else {
        expect(cls).toEqual(expect.arrayContaining(["border-2", "border-loss"]));
        expect(cls.some((c) => c.startsWith("bg-"))).toBe(false);
      }
    }
  });
});

describe("LeaderboardRow indicators and focus (#310)", () => {
  it("shows the hot streak as a lucide flame, labelled with the streak", () => {
    renderRow(row(), true);
    const streak = screen.getByTitle("4 wins in a row");
    expect(streak.querySelector("svg.lucide-flame")).not.toBeNull();
    expect(streak).toHaveTextContent("4 wins in a row");
  });

  it("gives every link in the row a focus ring, and the row a highlight while focus is inside", () => {
    const { container } = renderRow(row());
    for (const link of screen.getAllByRole("link")) {
      expect(link.className.split(/\s+/)).toEqual(expect.arrayContaining(["focus-visible:ring-2", "focus-visible:ring-ring"]));
    }
    expect(container.querySelector("tr")!.className.split(/\s+/)).toContain("focus-within:bg-muted/60");
  });
});

describe("LeaderboardRow, your own row (#312, WCAG 1.4.1)", () => {
  const renderYou = (isYou: boolean) =>
    render(
      <table>
        <tbody>
          <LeaderboardRow row={row()} onHotStreak={false} seasonWins={[]} totalsVisible isYou={isYou} />
        </tbody>
      </table>,
    );

  it("says You in text and marks the row as current, not only a tint", () => {
    renderYou(true);
    const mine = screen.getByRole("row");
    expect(mine).toHaveAttribute("aria-current", "true");
    expect(screen.getByTitle("This is you")).toHaveTextContent("You");
    expect(mine.className.split(/\s+/)).toContain("bg-primary/10");
  });

  it("is an ordinary row for everyone else", () => {
    renderYou(false);
    expect(screen.getByRole("row")).not.toHaveAttribute("aria-current");
    expect(screen.queryByText("You")).toBeNull();
  });
});
