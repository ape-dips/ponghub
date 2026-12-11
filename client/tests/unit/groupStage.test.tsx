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
