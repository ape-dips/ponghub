// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { GroupStage } from "@/components/tournament/GroupStage";
import { roundRobinMatches } from "@/lib/tournamentGroups";
import type { TournamentGroup } from "@/lib/types";
import { makeTournament } from "../fixtures/builders";

afterEach(cleanup);

const group: TournamentGroup = { id: "A", name: "Group A", playerIds: [1, 2, 3] };
const names = new Map([
  [1, "Ida"],
  [2, "Aksel"],
  [3, "Jørgen"],
]);

function renderGroup(decided: number) {
  const matches = roundRobinMatches(group).map((match, i) =>
    i < decided && match.playerOneId !== null
      ? { ...match, scores: [[11, 7]] as [number, number][], winnerId: match.playerOneId }
      : match,
  );
  const tournament = makeTournament({ kind: "groups", stage: "group", advancePerGroup: 2, groups: [group], participantIds: [1, 2, 3], matches });
  const { container } = render(<GroupStage tournament={tournament} names={names} canRecord={false} onOpen={vi.fn()} />);
  return container.querySelectorAll("tbody tr[data-advancing]");
}

describe("GroupStage qualifier marks", () => {
  it("marks nobody as going through before the group has played a match", () => {
    expect(renderGroup(0)).toHaveLength(0);
  });

  it("marks the top two once the group has a result", () => {
    expect(renderGroup(1)).toHaveLength(2);
  });
});

describe("GroupTable columns", () => {
  it("shows game difference and point difference, the two tie-breaks after wins", () => {
    // One match: Aksel beats Jørgen 11-7 (gAm0 is seeds 2 and 3).
    renderGroup(1);
    const headers = [...document.querySelectorAll("thead th abbr")].map((a) => a.getAttribute("title"));
    expect(headers.slice(-2)).toEqual(["Game difference", "Point difference"]);
    const cells = (id: number) => [...document.querySelectorAll(`tr[data-player-id="${id}"] td`)].map((td) => td.textContent);
    // rank, player, played, won, lost, games ±, points ±
    expect(cells(2)).toEqual(["1", "Aksel", "1", "1", "0", "+1", "+4"]);
    expect(cells(3)).toEqual(["3", "Jørgen", "1", "0", "1", "-1", "-4"]);
    expect(cells(1)).toEqual(["2", "Ida", "0", "0", "0", "0", "0"]);
  });
});

describe("GroupTable on a phone and for screen readers (#419)", () => {
  it("keeps four columns on a phone: rank, player, won and point difference", () => {
    renderGroup(1);
    const phone = [...document.querySelectorAll("thead th")].filter((th) => !th.classList.contains("hidden"));
    expect(phone.map((th) => th.textContent)).toEqual(["#", "Player", "W", "P±"]);
  });

  it("names the qualifying-place mark for screen readers and in a tooltip", () => {
    const rows = [...renderGroup(1)];
    const marks = rows.map((row) => row.querySelector('[role="img"]'));
    expect(marks.map((mark) => [mark?.getAttribute("aria-label"), mark?.getAttribute("title")])).toEqual([
      ["In a qualifying place", "In a qualifying place"],
      ["In a qualifying place", "In a qualifying place"],
    ]);
  });

  it("says what the difference columns mean, phones only the one they show", () => {
    renderGroup(1);
    expect(document.querySelector("[data-key='phone']")?.textContent).toBe("P± is point difference.");
    expect(document.querySelector("[data-key='wide']")?.textContent).toBe("G± is game difference, P± point difference.");
  });
});
