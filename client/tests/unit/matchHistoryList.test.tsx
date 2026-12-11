// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import MatchHistoryList from "@/components/match-history/MatchHistoryList";
import { makeMatch, makePlayers } from "@/tests/fixtures/builders";

// History shows a page of matches at a time, never the whole history (#243).

afterEach(cleanup);

const [ida, aksel] = makePlayers("Ida", "Aksel");
const playerIndex = new Map([ida, aksel].map((p) => [p.id, p]));
// Newest first, as the page passes them; the score tells the rows apart.
const matches = Array.from({ length: 120 }, (_, i) =>
  makeMatch({ id: 120 - i, playerIds: [ida.id, aksel.id], winnerId: ida.id, scores: [11, i % 10] }),
);

const renderList = (list = matches) =>
  render(
    <MatchHistoryList
      matches={list}
      playerIndex={playerIndex}
      sortedPlayers={[aksel, ida]}
      editingMatchId={null}
      savingMatchId={null}
      deletingMatchId={null}
      draft={null}
      onStartEditing={vi.fn()}
      onCancelEditing={vi.fn()}
      onSave={vi.fn()}
      onDelete={vi.fn()}
      onUpdateDraftPlayer={vi.fn()}
      onUpdateDraftScore={vi.fn()}
      onSelectWinner={vi.fn()}
    />,
  );

const rows = () => within(screen.getByRole("list", { name: "Matches" })).getAllByRole("listitem");

describe("MatchHistoryList paging", () => {
  it("shows the newest 50 matches first, and 50 more per Show more until all are shown", () => {
    renderList();
    expect(rows()).toHaveLength(50);
    expect(rows()[0]).toHaveTextContent("Ida 11-0 Aksel");
    expect(screen.getByText("Showing 50 of 120 matches")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(rows()).toHaveLength(100);
    expect(screen.getByText("Showing 100 of 120 matches")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(rows()).toHaveLength(120);
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();
  });

  it("shows no Show more when every match fits on the first page", () => {
    renderList(matches.slice(0, 50));
    expect(rows()).toHaveLength(50);
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });
});
