// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

afterEach(() => {
  cleanup();
});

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
    expect(within(listbox).getByRole("option", { name: "Gamma" })).toBeInTheDocument();
    expect(within(listbox).queryByRole("option", { name: "Alpha" })).toBeNull();

    await user.click(within(listbox).getByRole("option", { name: "Gamma" }));
    expect(input).toHaveValue("Gamma");
  });

  it("Enter selects the highlighted item and calls onValueChange", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const items = ["Alpha", "Beta", "Gamma"];

    render(
      <Combobox items={items} onValueChange={onValueChange}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.type(input, "al"); // only "Alpha" matches

    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{Enter}");

    expect(onValueChange).toHaveBeenCalledWith("Alpha");
    expect(screen.queryByRole("listbox")).toBeNull(); // dropdown closes
    // In controlled mode (onValueChange provided, no value prop) the parent
    // is responsible for updating value — the input reverts to "" until then
  });

  it("ArrowDown navigates to the next item; Enter selects it", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta", "Gamma"];

    render(
      <Combobox items={items}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    await user.click(input); // opens dropdown, index=0 (Alpha) highlighted

    await user.keyboard("{ArrowDown}"); // index=1 (Beta)
    await user.keyboard("{Enter}");

    expect(input).toHaveValue("Beta");
  });

  it("ArrowUp does not go below index 0", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta"];

    render(
      <Combobox items={items}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);

    // Press ArrowUp from first item — should stay at Alpha
    await user.keyboard("{ArrowUp}");
    await user.keyboard("{Enter}");

    expect(input).toHaveValue("Alpha");
  });

  it("ArrowDown on closed dropdown opens it without navigating", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta"];

    render(
      <Combobox items={items}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.keyboard("{Escape}"); // close first

    expect(screen.queryByRole("listbox")).toBeNull();

    await user.keyboard("{ArrowDown}"); // should re-open

    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("Escape closes the dropdown", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta"];

    render(
      <Combobox items={items}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("blurring the input (Tab away) closes the dropdown", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta"];

    render(
      <div>
        <Combobox items={items}>
          <ComboboxInput placeholder="Search" />
          <ComboboxContent>
            <ComboboxList<string>>
              {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        <button type="button">Next</button>
      </div>,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    await user.tab(); // moves focus to "Next" button, triggering blur on input
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("shows ComboboxEmpty when no options match the query", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta"];

    render(
      <Combobox items={items}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxEmpty>No results found</ComboboxEmpty>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.type(input, "xyz");

    expect(screen.getByText("No results found")).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Alpha" })).toBeNull();
  });

  it("first character typed is not dropped when dropdown opens via typing", async () => {
    const user = userEvent.setup();
    const items = ["Aksel", "Bjørn", "Christian"];

    render(
      <Combobox items={items} getItemLabel={(s) => s}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    // Focus without clicking (Tab) to avoid onMouseDown clearing the query
    input.focus();

    // Type "Aksel" — previously the "A" was dropped, leaving "ksel" as the query
    await user.type(input, "Aksel");

    const listbox = screen.getByRole("listbox");
    expect(within(listbox).getByRole("option", { name: "Aksel" })).toBeInTheDocument();
    // Christian and Bjørn should be filtered out
    expect(within(listbox).queryByRole("option", { name: "Bjørn" })).toBeNull();
    expect(within(listbox).queryByRole("option", { name: "Christian" })).toBeNull();
  });

  it("typing into a prefilled combobox filters by typed chars only, not the label", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta", "Gamma"];

    render(
      <Combobox items={items} value="Alpha" getItemLabel={(s) => s}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    expect(input).toHaveValue("Alpha");

    // Focus without clicking so onMouseDown doesn't clear the query for us
    input.focus();
    await user.type(input, "ga");

    const listbox = screen.getByRole("listbox");
    // Should filter by "ga", not "Alphaga"
    expect(within(listbox).getByRole("option", { name: "Gamma" })).toBeInTheDocument();
    expect(within(listbox).queryByRole("option", { name: "Alpha" })).toBeNull();
    expect(within(listbox).queryByRole("option", { name: "Beta" })).toBeNull();
  });

  it("opening the dropdown clears the query to show all options", async () => {
    const user = userEvent.setup();
    const items = ["Alpha", "Beta", "Gamma"];

    render(
      <Combobox items={items} value="Alpha" getItemLabel={(s) => s}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    // Input shows the selected value when closed
    expect(input).toHaveValue("Alpha");

    // Clicking opens dropdown and clears query to show all items
    await user.click(input);
    const listbox = screen.getByRole("listbox");
    // The selected item renders a "Selected" badge, making its accessible name "AlphaSelected"
    expect(within(listbox).getByRole("option", { name: /Alpha/ })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: "Beta" })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: "Gamma" })).toBeInTheDocument();
  });
});

describe("combobox options (#182)", () => {
  it("each option is itself the interactive element, with no control nested inside", async () => {
    const user = userEvent.setup();
    render(
      <Combobox items={["Alpha", "Beta"]} value="Alpha" getItemLabel={(s) => s}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    await user.click(screen.getByRole("combobox"));
    const listbox = screen.getByRole("listbox");
    expect(within(listbox).getAllByRole("option")).toHaveLength(2);
    expect(within(listbox).queryAllByRole("button")).toHaveLength(0);
    expect(listbox.querySelectorAll("[tabindex], a, input, select, textarea")).toHaveLength(0);
  });

  it("points the input at the highlighted option for screen readers", async () => {
    const user = userEvent.setup();
    render(
      <Combobox items={["Alpha", "Beta"]}>
        <ComboboxInput placeholder="Search" />
        <ComboboxContent>
          <ComboboxList<string>>
            {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );

    const input = screen.getByRole("combobox");
    expect(input).not.toHaveAttribute("aria-activedescendant");
    await user.click(input);
    const [alpha, beta] = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(input).toHaveAttribute("aria-activedescendant", alpha.id);
    await user.keyboard("{ArrowDown}");
    expect(input).toHaveAttribute("aria-activedescendant", beta.id);
  });
});
