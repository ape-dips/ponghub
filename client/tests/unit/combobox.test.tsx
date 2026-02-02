// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

describe("combobox", () => {
  it("filters options and selects an item", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta", "Gamma"];

    render(
      <Combobox items={items}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.type(input, "ga");

    const listbox = screen.getByRole("listbox");
    expect(within(listbox).getByRole("button", { name: "Gamma" })).toBeInTheDocument();
    expect(within(listbox).queryByRole("button", { name: "Alpha" })).toBeNull();

    await user.click(within(listbox).getByRole("button", { name: "Gamma" }));
    expect(input).toHaveValue("Gamma");
  });
});
