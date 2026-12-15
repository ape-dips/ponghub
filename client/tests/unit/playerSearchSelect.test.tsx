// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import { makePlayers } from "../fixtures/builders";

const players = makePlayers("Ida", "Aksel", "Jørgen");

afterEach(() => {
  cleanup();
});

describe("PlayerSearchSelect", () => {
  it("allows clearing the selection", async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(
      <PlayerSearchSelect
        players={players}
        value={1}
        onChange={handleChange}
        allowEmptyOption
        emptyOptionLabel="Clear selection"
      />,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.clear(input);

    const listbox = screen.getByRole("listbox");
    const clearOption = within(listbox).getAllByRole("option")[0];
    await user.click(clearOption);

    expect(handleChange).toHaveBeenCalledWith("");
  });

  it("excludes players listed in excludedIds", async () => {
    const user = userEvent.setup();

    render(
      <PlayerSearchSelect
        players={players}
        value={""}
        onChange={() => undefined}
        excludedIds={[2]}
      />,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    const listbox = screen.getByRole("listbox");

    expect(within(listbox).queryByRole("option", { name: "Aksel" })).toBeNull();
    expect(within(listbox).getByRole("option", { name: "Ida" })).toBeInTheDocument();
  });
});

describe("PlayerSearchSelect recent players", () => {
  it("lists the recent players first, in the given order, marked Recent, then the rest alphabetically", async () => {
    const user = userEvent.setup();
    const roster = makePlayers("Ida", "Åse", "Jørgen", "Aksel");

    render(
      <PlayerSearchSelect players={roster} value={""} onChange={() => undefined} recentIds={[3, 1]} />,
    );

    await user.click(screen.getByRole("combobox"));
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["JørgenRecent", "IdaRecent", "Aksel", "Åse"]);
  });

  it("drops recent ids that are excluded or unknown", async () => {
    const user = userEvent.setup();

    render(
      <PlayerSearchSelect players={players} value={""} onChange={() => undefined} recentIds={[2, 99, 3]} excludedIds={[2]} />,
    );

    await user.click(screen.getByRole("combobox"));
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["JørgenRecent", "Ida"]);
  });

  it("doesn't offer a hidden player (#332), unless it's the one already picked", async () => {
    const user = userEvent.setup();
    const withHidden = players.map((p) => (p.name === "Aksel" ? { ...p, hidden: true as const } : p));

    const { unmount } = render(<PlayerSearchSelect players={withHidden} value={""} onChange={() => undefined} />);
    await user.click(screen.getByRole("combobox"));
    expect(within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Ida", "Jørgen"]);
    unmount();

    render(<PlayerSearchSelect players={withHidden} value={2} onChange={() => undefined} />);
    expect(screen.getByRole("combobox")).toHaveValue("Aksel");
  });
});
