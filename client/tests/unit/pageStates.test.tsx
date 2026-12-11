// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LeaderboardLoading from "@/app/(leaderboard)/loading";
import PageError from "@/app/error";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("loading state (#310)", () => {
  it("shows the page frame with row placeholders and says Loading… to screen readers", () => {
    render(<LeaderboardLoading />);
    expect(screen.getByRole("main")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.getByRole("main").querySelectorAll("li")).toHaveLength(8);
  });
});

describe("error state (#310)", () => {
  it("says the page could not load, and Try again retries it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const retry = vi.fn();
    render(<PageError error={new Error("redis down")} retry={retry} />);

    expect(screen.getByRole("heading", { level: 1, name: "Could not load this page" })).toBeVisible();
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
