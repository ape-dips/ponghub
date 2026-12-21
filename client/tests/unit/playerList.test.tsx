// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlayerList from "@/components/player-manager/PlayerList";
import type { Player } from "@/lib/types";
import { makePlayer } from "../fixtures/builders";

// The roster's inline edit with the keyboard only (docs/design-principles.md, Keyboard 3 and 4; #417).

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/players",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

afterEach(cleanup);

const PLAYERS = [makePlayer({ id: 1, name: "Ada" }), makePlayer({ id: 2, name: "Bo" }), makePlayer({ id: 3, name: "Cy" })];

/** PlayerList with the state PlayerManager keeps: saving renames, deleting removes. */
function Roster({ saving = null }: { saving?: number | null }) {
  const [players, setPlayers] = useState<Player[]>(PLAYERS);
  const [editing, setEditing] = useState<number | null>(null);
  const [name, setName] = useState("");
  return (
    <PlayerList
      players={players}
      editingPlayerId={editing}
      editingName={name}
      savingPlayerId={saving}
      deletingPlayerId={null}
      onEditingNameChange={setName}
      onSubmitEdit={(event) => {
        event.preventDefault();
        setPlayers((prev) => prev.map((p) => (p.id === editing ? { ...p, name } : p)));
        setEditing(null);
      }}
      onStartEditing={(player) => {
        setEditing(player.id);
        setName(player.name);
      }}
      onCancelEditing={() => setEditing(null)}
      onDelete={(id) => {
        setPlayers((prev) => prev.filter((p) => p.id !== id));
        setEditing(null);
      }}
    />
  );
}

describe("Roster inline edit", () => {
  it("cancels with Escape and puts focus back on the player's Edit button", async () => {
    const user = userEvent.setup();
    render(<Roster />);
    await user.click(screen.getByRole("button", { name: "Edit Bo" }));
    expect(screen.getByRole("textbox", { name: "Player name" })).toHaveFocus();
    await user.keyboard("x{Escape}");
    expect(screen.queryByRole("textbox", { name: "Player name" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Bo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Bo" })).toHaveFocus();
  });

  it("puts focus back on the Edit button after Cancel and after Save", async () => {
    const user = userEvent.setup();
    render(<Roster />);
    await user.click(screen.getByRole("button", { name: "Edit Bo" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Edit Bo" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Edit Bo" }));
    await user.keyboard("{Control>}a{/Control}Bea{Enter}");
    expect(screen.getByRole("button", { name: "Edit Bea" })).toHaveFocus();
  });

  it("moves focus to the next player after a delete, or the one before at the end", async () => {
    const user = userEvent.setup();
    render(<Roster />);
    await user.click(screen.getByRole("button", { name: "Edit Bo" }));
    await user.click(screen.getByRole("button", { name: "Delete Bo" }));
    expect(screen.getByRole("link", { name: "Cy" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Edit Cy" }));
    await user.click(screen.getByRole("button", { name: "Delete Cy" }));
    expect(screen.getByRole("link", { name: "Ada" })).toHaveFocus();
  });

  it("puts Cancel and Save first and Delete last, so Delete isn't the next Tab stop after the field", async () => {
    const user = userEvent.setup();
    render(<Roster />);
    await user.click(screen.getByRole("button", { name: "Edit Bo" }));
    const form = screen.getByRole("form", { name: "Edit Bo" });
    expect(within(form).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      "Cancel",
      "Save",
      "Delete Bo",
    ]);
  });

  it("keeps Save focusable while it saves, so focus isn't lost to the page", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Roster />);
    await user.click(screen.getByRole("button", { name: "Edit Bo" }));
    rerender(<Roster saving={2} />);
    expect(screen.getByRole("button", { name: "Saving…" })).toBeEnabled();
  });

  it("gives each name link a focus ring", () => {
    render(<Roster />);
    for (const link of screen.getAllByRole("link")) {
      expect(link.className.split(/\s+/)).toEqual(expect.arrayContaining(["focus-visible:ring-2", "focus-visible:ring-ring"]));
    }
  });
});
