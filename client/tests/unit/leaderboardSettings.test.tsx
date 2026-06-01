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
