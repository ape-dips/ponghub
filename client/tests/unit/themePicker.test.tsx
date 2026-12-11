// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ThemePicker from "@/components/shell/ThemePicker";

afterEach(cleanup);

describe("ThemePicker in the footer", () => {
  afterEach(() => {
    document.getElementById("theme-tokens")?.remove();
    delete document.documentElement.dataset.theme;
    document.cookie = "theme=; path=/; max-age=0";
    document.querySelectorAll('meta[name="darkreader-lock"]').forEach((meta) => meta.remove());
  });

  it("lists every theme, marks the current one and applies a new one without closing", async () => {
    const { themes } = await import("@/lib/themes");
    const style = document.createElement("style");
    style.id = "theme-tokens";
    document.head.appendChild(style);
    document.documentElement.dataset.theme = "isak";

    const user = userEvent.setup();
    render(<ThemePicker className="" />);
    await user.click(screen.getByRole("button", { name: "Theme" }));

    const items = screen.getAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual(Object.values(themes).map((t) => t.label));
    expect(screen.getByRole("menuitemradio", { name: "Isak Numbah One" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("menuitemradio", { name: "Aksel Numbah Two" }));

    expect(document.cookie).toContain("theme=coffee");
    expect(document.documentElement.dataset.theme).toBe("coffee");
    expect(style.textContent).toContain(`--primary:${themes.coffee.tokens.primary};`);
    expect(screen.getByRole("menuitemradio", { name: "Aksel Numbah Two" })).toHaveAttribute("aria-checked", "true");
  });

  it("adds Dark Reader's opt-out once when switching to a dark theme", async () => {
    document.documentElement.dataset.theme = "coffee";

    const user = userEvent.setup();
    render(<ThemePicker className="" />);
    await user.click(screen.getByRole("button", { name: "Theme" }));

    const locks = () => document.querySelectorAll('meta[name="darkreader-lock"]').length;
    expect(locks()).toBe(0);

    await user.click(screen.getByRole("menuitemradio", { name: "Isak Numbah One" }));
    expect(locks()).toBe(1);

    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(locks()).toBe(1);
  });
});
