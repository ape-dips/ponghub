// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import MatchupClient from "@/components/MatchupClient";
import { makePlayer } from "../fixtures/builders";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/matchup",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

afterEach(cleanup);

const ada = makePlayer({ id: 1, name: "Ada" });
const ben = makePlayer({ id: 2, name: "Ben" });

const renderNeverMet = () =>
  render(
    <MatchupClient
      playerA={ada}
      playerB={ben}
      h2hStats={{ playerOneWins: 0, playerTwoWins: 0, totalMatches: 0, playerOneWinRate: 0, playerTwoWinRate: 0, lastGame: null }}
      eloHistoryA={[]}
      eloHistoryB={[]}
      filteredMatches={[]}
    />,
  );

describe("MatchupClient", () => {
  it("calls the chart ELO history, as on Insights", () => {
    renderNeverMet();
    expect(screen.getByRole("heading", { name: "ELO history" })).toBeInTheDocument();
  });

  it("says once that two players never met, with no empty match history", () => {
    renderNeverMet();
    expect(screen.getAllByText(/no matches/i)).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Match history" })).not.toBeInTheDocument();
    expect(screen.getByText("0–0")).toHaveClass("text-muted-foreground");
  });

  it("links each name to the player's Insights", () => {
    renderNeverMet();
    expect(screen.getByRole("link", { name: "Ada" })).toHaveAttribute("href", "/players/insights?player=1");
    expect(screen.getByRole("link", { name: "Ben" })).toHaveAttribute("href", "/players/insights?player=2");
  });
});
