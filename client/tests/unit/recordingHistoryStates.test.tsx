// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { AuthProvider } from "@/components/auth/AuthContext";
import { AccountProvider } from "@/components/auth/AccountContext";
import MatchHistoryManager from "@/components/MatchHistoryManager";
import MatchResultForm from "@/app/match/report/MatchResultForm";
import type { Match, Player } from "@/lib/types";
import { makeMatch, makePlayers } from "../fixtures/builders";

// The design pass on recording and history (#418): the states a page shows
// when the league is empty, a filter finds nothing, or a score is refused.

const services = vi.hoisted(() => ({ players: [] as Player[], matches: [] as Match[] }));
vi.mock("@/lib/server/services/factory", () => ({
  getServices: async () => ({
    playerService: { listPlayers: () => services.players },
    matchService: { listMatches: () => services.matches },
    seasonsService: { getActiveSeason: () => null, getMmrConfig: () => undefined },
  }),
}));

// The old URLs: the legacy league, without touching storage.
vi.mock("@/lib/server/pageLeague", () => ({ pageLeague: async () => ({ id: "legacy", prefix: "" }) }));
vi.mock("@/lib/server/pageLeagueName", () => ({ pageLeagueNameOrNull: async () => null }));

afterEach(() => {
  cleanup();
  services.players = [];
  services.matches = [];
});

const Providers = ({ children }: { children: ReactNode }) => (
  <AuthProvider>
    <AccountProvider>{children}</AccountProvider>
  </AuthProvider>
);

describe("Record Match with fewer than two players", () => {
  it("says where to add players instead of showing a form that can't be sent", async () => {
    const { default: MatchPage } = await import("@/app/match/page");
    services.players = makePlayers("Ida");
    render(await MatchPage({}), { wrapper: Providers });

    expect(screen.getByText("Add players on the Players page to record a match.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Record result" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Record by voice" })).toBeNull();
  });

  it("doesn't count a hidden player (#332)", async () => {
    const { default: MatchPage } = await import("@/app/match/page");
    const [ida, aksel] = makePlayers("Ida", "Aksel");
    services.players = [ida, { ...aksel, hidden: true }];
    render(await MatchPage({}), { wrapper: Providers });

    expect(screen.getByText("Add players on the Players page to record a match.")).toBeVisible();
  });
});

describe("Record Match refusing a score", () => {
  it("announces why as an alert", () => {
    const [ida, aksel] = makePlayers("Ida", "Aksel");
    render(
      <MatchResultForm players={[ida, aksel]} initialPlayerOneId={ida.id} initialPlayerTwoId={aksel.id} initialScores={[11, 10]} />,
      { wrapper: Providers },
    );
    fireEvent.click(screen.getByRole("button", { name: "Record result" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Must win by two.");
  });
});

describe("Match History filters", () => {
  const [ida, aksel, siri] = makePlayers("Ida", "Aksel", "Siri");
  const matches = [makeMatch({ id: 1, playerIds: [ida.id, aksel.id], winnerId: ida.id, scores: [11, 5] })];

  const pickPlayer = async (name: string) => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("combobox", { name: "Player" }));
    await user.click(within(screen.getByRole("listbox")).getByRole("option", { name }));
  };

  it("tells screen readers how many matches a filter finds", async () => {
    render(<MatchHistoryManager initialMatches={matches} players={[ida, aksel, siri]} now={Date.parse("2026-01-02T12:00:00Z")} />, { wrapper: Providers });
    expect(screen.getByRole("status")).toHaveTextContent("");

    await pickPlayer("Ida");
    expect(screen.getByRole("status")).toHaveTextContent("1 match");
  });

  it("says no matches for these filters when a filter finds none", async () => {
    render(<MatchHistoryManager initialMatches={matches} players={[ida, aksel, siri]} now={Date.parse("2026-01-02T12:00:00Z")} />, { wrapper: Providers });

    await pickPlayer("Siri");
    expect(screen.getByRole("status")).toHaveTextContent("No matches for these filters.");
    expect(screen.queryAllByRole("list", { name: /^Matches/ })).toEqual([]);
  });
});

describe("Hall of Fame with no matches", () => {
  it("says so once instead of on every record", async () => {
    const { default: StatsPage } = await import("@/app/stats/page");
    services.players = makePlayers("Ida", "Aksel");
    render(await StatsPage({}));

    expect(screen.getByText("No matches recorded yet.")).toBeVisible();
    expect(screen.queryByRole("article")).toBeNull();
  });
});
