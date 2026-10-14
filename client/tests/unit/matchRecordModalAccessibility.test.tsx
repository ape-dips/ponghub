// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import MatchRecordModal from "@/components/MatchRecordModal";
import { AuthProvider } from "@/components/auth/AuthContext";
import type { ReactNode } from "react";
import { makeMmrConfig, makePlayers } from "../fixtures/builders";

const mockPlayers = makePlayers("Player One", "Player Two");

const mockMmrConfig = makeMmrConfig({ initialRating: 1000 });

afterEach(() => {
  cleanup();
});

// Mock next/navigation to prevent errors in MatchResultForm
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const Wrapper = ({ children }: { children: ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

describe("MatchRecordModal Accessibility", () => {
  it("renders with DialogTitle for screen reader accessibility", () => {
    render(
      <MatchRecordModal
        isOpen={true}
        onOpenChange={() => {}}
        players={mockPlayers}
        mmrConfig={mockMmrConfig}
      />,
      { wrapper: Wrapper }
    );

    const dialogTitle = screen.getByText("Record Match Result");
    expect(dialogTitle).toBeInTheDocument();
  });

  it("hides DialogTitle from sighted users with sr-only class", () => {
    render(
      <MatchRecordModal
        isOpen={true}
        onOpenChange={() => {}}
        players={mockPlayers}
        mmrConfig={mockMmrConfig}
      />,
      { wrapper: Wrapper }
    );

    const dialogTitle = screen.getByText("Record Match Result");
    
    // sr-only elements should have display: none or similar visual hiding
    // but be available to screen readers via aria attributes
    expect(dialogTitle).toHaveClass("sr-only");
  });

  it("has proper ARIA attributes for dialog accessibility", () => {
    render(
      <MatchRecordModal
        isOpen={true}
        onOpenChange={() => {}}
        players={mockPlayers}
        mmrConfig={mockMmrConfig}
      />,
      { wrapper: Wrapper }
    );

    // Dialog uses portal and renders to document.body
    const dialog = document.body.querySelector("[role='dialog']");
    expect(dialog).toBeInTheDocument();

    // Dialog should be accessible via title
    const dialogTitle = screen.getByText("Record Match Result");
    expect(dialogTitle).toBeInTheDocument();
  });

  it("does not throw when opening modal", () => {
    expect(() => {
      render(
        <MatchRecordModal
          isOpen={true}
          onOpenChange={() => {}}
          players={mockPlayers}
          mmrConfig={mockMmrConfig}
        />,
        { wrapper: Wrapper }
      );
    }).not.toThrow();
  });

  it("supports controlled open/close state", () => {
    const mockOnOpenChange = vi.fn();
    
    const { rerender } = render(
      <MatchRecordModal
        isOpen={true}
        onOpenChange={mockOnOpenChange}
        players={mockPlayers}
        mmrConfig={mockMmrConfig}
      />,
      { wrapper: Wrapper }
    );

    // Modal should be open
    const dialogTitle = screen.getByText("Record Match Result");
    expect(dialogTitle).toBeInTheDocument();

    // Rerender with closed state
    rerender(
      <MatchRecordModal
        isOpen={false}
        onOpenChange={mockOnOpenChange}
        players={mockPlayers}
        mmrConfig={mockMmrConfig}
      />,
    );

    // Dialog content should not be visible when closed
    // (Radix Dialog removes from DOM when closed with `open` prop)
    expect(screen.queryByText("Record Match Result")).not.toBeInTheDocument();
  });
});
