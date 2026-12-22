// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlayerCompareClient from "@/components/PlayerCompareClient";
import CompareTable from "@/components/compare/CompareTable";
import { computePlayerInsights } from "@/lib/playerStats";
import { makeMatch, makePlayers } from "../fixtures/builders";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/players/compare",
  useSearchParams: () => new URLSearchParams("a=1&b=2"),
  useParams: () => ({}),
}));

afterEach(cleanup);

const NOW = Date.parse("2026-02-02T12:00:00Z");
const players = makePlayers("Ida", "Aksel", "Jørgen");
const matches = [makeMatch({ id: 1, playerIds: [1, 2], winnerId: 1 })];
const noHeadToHead = { aWins: 0, bWins: 0, total: 0 };

describe("PlayerCompareClient", () => {
  it("doesn't offer the player already picked on the other side", async () => {
    const user = userEvent.setup();
    render(
      <PlayerCompareClient now={NOW} players={players} matches={matches} initialPlayerAId={1} initialPlayerBId={2} headToHead={{ totalMatches: 1, playerOneWins: 1, playerTwoWins: 0, playerOneWinRate: 1, playerTwoWinRate: 0, lastGame: null }} />,
    );

    await user.click(screen.getByRole("combobox", { name: "Player B" }));
    const listbox = screen.getByRole("listbox");
    expect(within(listbox).queryByRole("option", { name: "Ida" })).toBeNull();
    expect(within(listbox).getByRole("option", { name: "Jørgen" })).toBeInTheDocument();
  });
});

describe("CompareTable", () => {
  const a = computePlayerInsights(1, players, matches, NOW);
  const b = computePlayerInsights(2, players, matches, NOW);

  it("tells screen readers which side leads a row, not just by colour", () => {
    render(<CompareTable a={a} b={b} headToHead={noHeadToHead} />);
    const winRate = screen.getByRole("rowheader", { name: "Win rate" }).closest("tr")!;
    const [left, right] = within(winRate).getAllByRole("cell");
    // The visible text stays the value; the name screen readers get adds who leads.
    expect(left).toHaveTextContent(/^100%$/);
    expect(left).toHaveAccessibleName("100% (leads)");
    expect(right).not.toHaveAccessibleName(/leads/);
  });

  it("sets the tier, a word, in the text face", () => {
    render(<CompareTable a={a} b={b} headToHead={noHeadToHead} />);
    const tier = screen.getByRole("rowheader", { name: "Tier" }).closest("tr")!;
    for (const cell of within(tier).getAllByRole("cell")) {
      expect(cell).toHaveClass("font-sans");
      expect(cell).not.toHaveClass("font-stats");
    }
  });
});
