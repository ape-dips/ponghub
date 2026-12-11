// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import MatchHistoryList from "@/components/match-history/MatchHistoryList";
import { makeMatch, makePlayers } from "@/tests/fixtures/builders";

// History shows a page of matches at a time, never the whole history (#243).
//
// Every row carries its own dropdown menu, so rendering pages of 50 in jsdom
// took ~3 s and timed out under load (#295). The list pages by
// MATCH_HISTORY_PAGE_SIZE, so here a page is 3 rows: a list that hard-coded
// its page size would fail these tests, and the last test pins the real size.
const { PAGE } = vi.hoisted(() => ({ PAGE: 3 }));
vi.mock("@/lib/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/config")>()),
  MATCH_HISTORY_PAGE_SIZE: PAGE,
}));

afterEach(cleanup);

const [ida, aksel] = makePlayers("Ida", "Aksel");
const playerIndex = new Map([ida, aksel].map((p) => [p.id, p]));
// Newest first, as the page passes them; the score tells the rows apart.
const matches = Array.from({ length: 2 * PAGE + 1 }, (_, i) =>
  makeMatch({ id: 2 * PAGE + 1 - i, playerIds: [ida.id, aksel.id], winnerId: ida.id, scores: [11, i] }),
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

const rowScores = () =>
  within(screen.getByRole("list", { name: "Matches" }))
    .getAllByRole("listitem")
    .map((row) => row.textContent?.match(/Ida (\d+-\d+) Aksel/)?.[1]);

describe("MatchHistoryList paging", () => {
  it("shows the newest page of matches first, and a page more per Show more until all are shown", () => {
    renderList();
    expect(rowScores()).toEqual(["11-0", "11-1", "11-2"]);
    expect(screen.getByText("Showing 3 of 7 matches")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(rowScores()).toEqual(["11-0", "11-1", "11-2", "11-3", "11-4", "11-5"]);
    expect(screen.getByText("Showing 6 of 7 matches")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(rowScores()).toEqual(["11-0", "11-1", "11-2", "11-3", "11-4", "11-5", "11-6"]);
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();
  });

  it("shows no Show more when every match fits on the first page", () => {
    renderList(matches.slice(0, PAGE));
    expect(rowScores()).toEqual(["11-0", "11-1", "11-2"]);
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });

  it("pages by 50 matches in the app", async () => {
    const config = await vi.importActual<typeof import("@/lib/config")>("@/lib/config");
    expect(config.MATCH_HISTORY_PAGE_SIZE).toBe(50);
  });
});
