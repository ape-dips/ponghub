// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import { makePlayers } from "../fixtures/builders";

const players = makePlayers("Pam", "Jim", "Dwight");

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

    expect(within(listbox).queryByRole("option", { name: "Jim" })).toBeNull();
    expect(within(listbox).getByRole("option", { name: "Pam" })).toBeInTheDocument();
  });
});
