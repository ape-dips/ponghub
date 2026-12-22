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

// Monday 21 Dec 2026, 13:00 in Oslo; the default matches are all on 1 Jan 2026.
const NOW = Date.parse("2026-12-21T12:00:00Z");

const renderList = (list = matches) =>
  render(
    <MatchHistoryList
      matches={list}
      now={NOW}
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
  screen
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

describe("MatchHistoryList day headings (#434)", () => {
  const day = (id: number, recordedAt: string) =>
    makeMatch({ id, playerIds: [ida.id, aksel.id], winnerId: ida.id, scores: [11, id], recordedAt });
  // Newest first; a page is 3 rows. Three today, two yesterday.
  const byDay = [
    day(8, "2026-12-21T11:45:00Z"), // 12:45 Oslo
    day(7, "2026-12-21T09:05:00Z"), // 10:05
    day(6, "2026-12-20T23:30:00Z"), // 00:30 on the 21st, still Today in Oslo
    day(5, "2026-12-20T22:30:00Z"), // 23:30 on the 20th, Yesterday
    day(4, "2026-12-20T10:00:00Z"),
    day(3, "2026-12-19T10:00:00Z"),
    day(2, "2025-12-19T10:00:00Z"),
  ];

  const headings = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  const group = (heading: string) => screen.getByRole("list", { name: `Matches, ${heading}` });

  it("puts each day's rows under its heading, with the time only", () => {
    renderList(byDay.slice(0, 3));
    expect(headings()).toEqual(["Today"]);
    const times = within(group("Today"))
      .getAllByRole("listitem")
      .map((row) => row.querySelector("time")?.textContent);
    expect(times).toEqual(["12:45", "10:05", "00:30"]);
    expect(within(group("Today")).queryByText(/Dec/)).not.toBeInTheDocument();
  });

  it("names Yesterday, then weekday and day, and the year only for another year", () => {
    renderList(byDay);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(headings()).toEqual(["Today", "Yesterday", "Sat 19 Dec", "Fri 19 Dec 2025"]);
  });

  it("keeps one heading for a day that goes on past the page boundary", () => {
    // Four rows today: the 4th is the first row of page 2.
    renderList([day(9, "2026-12-21T12:00:00Z"), ...byDay]);
    expect(headings()).toEqual(["Today"]);
    expect(within(group("Today")).getAllByRole("listitem")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(headings()).toEqual(["Today", "Yesterday"]);
    expect(within(group("Today")).getAllByRole("listitem")).toHaveLength(4);
    expect(within(group("Yesterday")).getAllByRole("listitem")).toHaveLength(2);
  });

  it("keeps the full date and time on the time element", () => {
    renderList(byDay.slice(0, 1));
    const time = screen.getByText("12:45");
    expect(time).toHaveAttribute("datetime", "2026-12-21T11:45:00Z");
    expect(time).toHaveAttribute("title", "21 Dec 2026, 12:45");
  });
});
