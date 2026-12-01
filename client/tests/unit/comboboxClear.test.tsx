// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";

const LONG = "Maximilian Alexander von Habsburg-Kristoffersen";

const renderPicker = (value: string | null) =>
  render(
    <Combobox items={[LONG, "Bo"]} value={value} getItemLabel={(s) => s}>
      <ComboboxInput placeholder="Search" showClear />
      <ComboboxContent>
        <ComboboxList<string>>{(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}</ComboboxList>
      </ComboboxContent>
    </Combobox>,
  );

afterEach(cleanup);

// jsdom has no layout, so these pin the classes that make the room; the phone
// e2e in match-recording.spec.ts measures the real boxes.
describe("combobox clear button (#232)", () => {
  it("the input itself reserves room for the 44px clear button and truncates with an ellipsis", () => {
    renderPicker(LONG);
    const input = screen.getByRole("combobox");
    const clear = screen.getByRole("button", { name: "Clear selection" });

    expect(input).toHaveValue(LONG);
    expect(clear).toHaveClass("size-11", "lg:size-9");
    expect(input).toHaveClass("truncate", "pr-12", "lg:pr-10");
  });

  it("an empty picker has no clear button and keeps its normal padding", () => {
    renderPicker(null);
    expect(screen.queryByRole("button", { name: "Clear selection" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).not.toHaveClass("pr-12");
  });
});
