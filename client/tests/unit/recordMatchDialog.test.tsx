// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { RecordMatchDialog } from "@/components/tournament/RecordMatchDialog";
import { AuthProvider } from "@/components/auth/AuthContext";
import { AccountProvider } from "@/components/auth/AccountContext";
import type { Tournament, TournamentMatch } from "@/lib/types";

afterEach(cleanup);

const match: TournamentMatch = {
  id: "r0m0",
  round: 0,
  position: 0,
  playerOneId: 1,
  playerTwoId: 2,
  isBye: false,
  format: "bo3",
};
const tournament: Tournament = {
  id: "t1",
  name: "Cup",
  createdAt: "2026-01-01T00:00:00.000Z",
  status: "active",
  participantIds: [1, 2],
  matches: [match],
};

const Wrapper = ({ children }: { children: ReactNode }) => (
  <AuthProvider>
    <AccountProvider>{children}</AccountProvider>
  </AuthProvider>
);

function renderDialog() {
  render(
    <RecordMatchDialog
      tournament={tournament}
      match={match}
      players={[
        { id: 1, name: "Ida" },
        { id: 2, name: "Aksel" },
      ]}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
    { wrapper: Wrapper },
  );
}

// Each game row has a score input per player: [p1, p2, p1, p2, ...].
const scoreInputs = () => screen.getAllByRole("textbox");
const setScore = (game: number, player: 0 | 1, value: number) =>
  fireEvent.change(scoreInputs()[game * 2 + player], { target: { value: String(value) } });

describe("RecordMatchDialog best-of series", () => {
  it("starts a best-of-3 with one empty game", () => {
    renderDialog();
    expect(scoreInputs()).toHaveLength(2);
  });

  it("adds the next game once the current one has a result", () => {
    renderDialog();
    setScore(0, 0, 11);
    expect(scoreInputs()).toHaveLength(4);
  });

  it("stops adding games once the series is decided", () => {
    renderDialog();
    setScore(0, 0, 11);
    setScore(1, 0, 11);
    expect(scoreInputs()).toHaveLength(4);
    expect(screen.getByText(/Winner:/)).toHaveTextContent("Ida");
  });

  it("goes to a deciding game at 1-1", () => {
    renderDialog();
    setScore(0, 0, 11);
    setScore(1, 1, 11);
    expect(scoreInputs()).toHaveLength(6);
  });
});
