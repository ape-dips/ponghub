// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import ActivityFeed from "@/components/ActivityFeed";
import SeasonRecapBanner from "@/components/SeasonRecap";
import { makeMatch } from "../fixtures/builders";

// The Leaderboard's side panels: Recent activity and Last 7 days (#417).

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const NOW = new Date("2026-06-30T12:00:00Z");
const names = { 1: "Ada", 2: "Bo" };

describe("Recent activity", () => {
  it("says yesterday in lower case, like the other times", () => {
    const yesterday = new Date(NOW.getTime() - 30 * 3_600_000).toISOString();
    render(<ActivityFeed now={NOW.getTime()} matches={[makeMatch({ id: 1, playerIds: [1, 2], winnerId: 1, recordedAt: yesterday })]} playerNames={names} />);
    expect(screen.getByText("yesterday")).toBeInTheDocument();
  });

  it("reads the time the server passed in, never the browser's clock, so both render the same", () => {
    // The browser's clock is a week later than the server's when it hydrates.
    vi.useFakeTimers({ now: NOW.getTime() + 7 * 24 * 3_600_000 });
    const fiveMinutesBefore = new Date(NOW.getTime() - 5 * 60_000).toISOString();
    render(<ActivityFeed now={NOW.getTime()} matches={[makeMatch({ id: 1, playerIds: [1, 2], winnerId: 1, recordedAt: fiveMinutesBefore })]} playerNames={names} />);
    expect(screen.getByText("5 min ago")).toBeInTheDocument();
  });

  it("shows five matches on phones and all ten from sm", () => {
    const matches = Array.from({ length: 10 }, (_, i) => makeMatch({ id: i + 1, playerIds: [1, 2], winnerId: 1 }));
    render(<ActivityFeed now={NOW.getTime()} matches={matches} playerNames={names} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(10);
    expect(rows.filter((r) => r.className.split(/\s+/).includes("max-sm:hidden"))).toHaveLength(5);
    expect(rows.slice(0, 5).some((r) => r.className.includes("max-sm:hidden"))).toBe(false);
  });

  it("gives the History link a focus ring", () => {
    render(<ActivityFeed now={NOW.getTime()} matches={[makeMatch({ id: 1, playerIds: [1, 2], winnerId: 1 })]} playerNames={names} />);
    const link = screen.getByRole("link", { name: "All matches in History" });
    expect(link.className.split(/\s+/)).toEqual(expect.arrayContaining(["focus-visible:ring-2", "focus-visible:ring-ring"]));
  });
});

describe("Last 7 days", () => {
  const recap = (fromRank: number | null) => ({
    biggestClimber: { playerId: 1, name: "Ada", delta: 40, fromRank, toRank: 3 },
    biggestFaller: null,
    mostActive: { name: "Bo", matchCount: 21 },
    biggestUpset: null,
  });

  it("marks a climber who had no rank before the week as new", () => {
    render(<SeasonRecapBanner recap={recap(null)} seasonName={null} seasonNumber={1} title="Last 7 days" />);
    expect(screen.getByText("Biggest climber").nextElementSibling?.textContent).toBe("Ada+40 · new → #3");
  });

  it("keeps the move between ranks for a climber who had one", () => {
    render(<SeasonRecapBanner recap={recap(8)} seasonName={null} seasonNumber={1} title="Last 7 days" />);
    expect(screen.getByText("Biggest climber").nextElementSibling?.textContent).toBe("Ada+40 · #8 → #3");
  });

  it("sets the count in the stats face and the word in the body face", () => {
    render(<SeasonRecapBanner recap={recap(8)} seasonName={null} seasonNumber={1} title="Last 7 days" />);
    expect(screen.getByText("21")).toHaveClass("font-stats");
    expect(screen.getByText("matches")).toHaveClass("font-sans");
  });
});
