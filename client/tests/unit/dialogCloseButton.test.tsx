// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

afterEach(() => {
  cleanup();
});

describe("DialogContent close button accessibility", () => {
  it("has aria-label on the close button", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test dialog</DialogTitle>
          <p>Content</p>
        </DialogContent>
      </Dialog>
    );

    const closeButton = screen.getByRole("button", { name: "Close dialog" });
    expect(closeButton).toBeInTheDocument();
    expect(closeButton).toHaveAttribute("aria-label", "Close dialog");
  });

  it("still renders the sr-only Close span for backwards compatibility", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test dialog</DialogTitle>
          <p>Content</p>
        </DialogContent>
      </Dialog>
    );

    const srOnlySpan = screen.getByText("Close");
    expect(srOnlySpan).toBeInTheDocument();
    expect(srOnlySpan).toHaveClass("sr-only");
  });
});
