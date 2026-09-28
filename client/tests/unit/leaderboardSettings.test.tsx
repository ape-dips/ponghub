// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LeaderboardSettings from "@/components/LeaderboardSettings";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

describe("LeaderboardSettings dropdown", () => {
  it("renders the settings trigger button", () => {
    render(<LeaderboardSettings placementRulesActive={false} />);
    expect(screen.getByRole("button", { name: /leaderboard settings/i })).toBeInTheDocument();
  });

  it("opens the dropdown and shows Hide inactive players item", async () => {
    const user = userEvent.setup();
    render(<LeaderboardSettings placementRulesActive={false} />);

    await user.click(screen.getByRole("button", { name: /leaderboard settings/i }));

    expect(screen.getByText("Hide inactive players")).toBeInTheDocument();
    expect(screen.queryByText("Hide placement")).not.toBeInTheDocument();
  });

  it("shows Hide placement item when placementRulesActive is true", async () => {
    const user = userEvent.setup();
    render(<LeaderboardSettings placementRulesActive={true} />);

    await user.click(screen.getByRole("button", { name: /leaderboard settings/i }));

    expect(screen.getByText("Hide inactive players")).toBeInTheDocument();
    expect(screen.getByText("Hide placement")).toBeInTheDocument();
  });

  it("dropdown content uses semantic foreground token, not hardcoded zinc-950", () => {
    const { container } = render(<LeaderboardSettings placementRulesActive={false} />);
    const allElements = container.ownerDocument.querySelectorAll("[class]");
    const hasZinc950 = Array.from(allElements).some((el) => {
      const cls = el.getAttribute("class") ?? "";
      return cls.includes("text-zinc-950");
    });
    expect(hasZinc950).toBe(false);
  });
});

describe("LeaderboardSettings theme swatches", () => {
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
    document.documentElement.dataset.theme = "clubhouse";

    const user = userEvent.setup();
    render(<LeaderboardSettings placementRulesActive={false} />);
    await user.click(screen.getByRole("button", { name: /leaderboard settings/i }));

    const items = screen.getAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual(Object.values(themes).map((t) => t.label));
    expect(screen.getByRole("menuitemradio", { name: "Clubhouse" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("menuitemradio", { name: "Fairway" }));

    expect(document.cookie).toContain("theme=fairway");
    expect(document.documentElement.dataset.theme).toBe("fairway");
    expect(style.textContent).toContain(`--primary:${themes.fairway.tokens.primary};`);
    expect(screen.getByRole("menuitemradio", { name: "Fairway" })).toHaveAttribute("aria-checked", "true");
  });

  it("adds Dark Reader's opt-out once when switching to a dark theme", async () => {
    document.documentElement.dataset.theme = "fairway";

    const user = userEvent.setup();
    render(<LeaderboardSettings placementRulesActive={false} />);
    await user.click(screen.getByRole("button", { name: /leaderboard settings/i }));

    const locks = () => document.querySelectorAll('meta[name="darkreader-lock"]').length;
    expect(locks()).toBe(0);

    await user.click(screen.getByRole("menuitemradio", { name: "Augusta" }));
    expect(locks()).toBe(1);

    await user.click(screen.getByRole("menuitemradio", { name: "Neon" }));
    expect(locks()).toBe(1);
  });
});
