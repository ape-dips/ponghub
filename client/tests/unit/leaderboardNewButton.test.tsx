// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, afterEach, vi, beforeEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const mockEnsureAuthenticated = vi.fn();
const mockUseAuthGate = vi.fn();

vi.mock("@/components/auth/useAuthGate", () => ({
  useAuthGate: () => mockUseAuthGate(),
}));

const defaultProps = {
  players: [],
  tableRows: [],
  seasonCountdown: null,
  leaderboardTotalsVisible: false,
  placementRulesActive: false,
  streakThreshold: 3,
  mmrConfig: undefined,
  lastPlayedCutoff: 0,
  previousSeason: null,
  previousSeasonWinnerId: null,
};

describe("LeaderboardClient New button — auth gating", () => {
  describe("when auth is enabled and user is not signed in", () => {
    beforeEach(() => {
      mockEnsureAuthenticated.mockReturnValue(false);
      mockUseAuthGate.mockReturnValue({
        token: null,
        isAuthEnabled: true,
        ensureAuthenticated: mockEnsureAuthenticated,
        authHeaders: {},
        handleUnauthorized: vi.fn(),
      });
    });

    it("renders the button with opacity-50 and cursor-not-allowed", () => {
      render(<LeaderboardClient {...defaultProps} />);
      const button = screen.getByRole("button", { name: /record a match/i });
      expect(button).toHaveClass("opacity-50");
      expect(button).toHaveClass("cursor-not-allowed");
    });

    it("sets aria-disabled on the button", () => {
      render(<LeaderboardClient {...defaultProps} />);
      const button = screen.getByRole("button", { name: /record a match/i });
      expect(button).toHaveAttribute("aria-disabled", "true");
    });

    it("shows sign-in title on the button", () => {
      render(<LeaderboardClient {...defaultProps} />);
      const button = screen.getByRole("button", { name: /record a match/i });
      expect(button).toHaveAttribute("title", "Sign in to record matches");
    });

    it("calls ensureAuthenticated with the sign-in message when clicked", () => {
      render(<LeaderboardClient {...defaultProps} />);
      fireEvent.click(screen.getByRole("button", { name: /record a match/i }));
      expect(mockEnsureAuthenticated).toHaveBeenCalledWith("Sign in to record matches");
    });

    it("does not open the match modal when clicked and unauthenticated", () => {
      render(<LeaderboardClient {...defaultProps} />);
      fireEvent.click(screen.getByRole("button", { name: /record a match/i }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  describe("when auth is enabled and user is signed in", () => {
    beforeEach(() => {
      mockEnsureAuthenticated.mockReturnValue(true);
      mockUseAuthGate.mockReturnValue({
        token: "valid-token",
        isAuthEnabled: true,
        ensureAuthenticated: mockEnsureAuthenticated,
        authHeaders: { "X-Ponghub-Token": "valid-token" },
        handleUnauthorized: vi.fn(),
      });
    });

    it("renders the button without locked styles", () => {
      render(<LeaderboardClient {...defaultProps} />);
      const button = screen.getByRole("button", { name: /record a match/i });
      expect(button).not.toHaveClass("opacity-50");
      expect(button).not.toHaveClass("cursor-not-allowed");
    });

    it("does not set aria-disabled", () => {
      render(<LeaderboardClient {...defaultProps} />);
      const button = screen.getByRole("button", { name: /record a match/i });
      expect(button).not.toHaveAttribute("aria-disabled");
    });

    it("shows the normal record-a-match title", () => {
      render(<LeaderboardClient {...defaultProps} />);
      const button = screen.getByRole("button", { name: /record a match/i });
      expect(button).toHaveAttribute("title", "Record a match");
    });
  });

  describe("when auth is disabled", () => {
    beforeEach(() => {
      mockEnsureAuthenticated.mockReturnValue(true);
      mockUseAuthGate.mockReturnValue({
        token: "auth-disabled",
        isAuthEnabled: false,
        ensureAuthenticated: mockEnsureAuthenticated,
        authHeaders: {},
        handleUnauthorized: vi.fn(),
      });
    });

    it("renders the button without locked styles", () => {
      render(<LeaderboardClient {...defaultProps} />);
      const button = screen.getByRole("button", { name: /record a match/i });
      expect(button).not.toHaveClass("opacity-50");
      expect(button).not.toHaveClass("cursor-not-allowed");
    });

    it("does not set aria-disabled", () => {
      render(<LeaderboardClient {...defaultProps} />);
      const button = screen.getByRole("button", { name: /record a match/i });
      expect(button).not.toHaveAttribute("aria-disabled");
    });
  });
});
