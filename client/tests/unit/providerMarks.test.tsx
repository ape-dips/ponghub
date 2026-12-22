// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import SocialSignInButtons from "@/components/auth/SocialSignInButtons";

// The sign-in buttons show the providers' own logos (#471): Google's four colours
// and Microsoft's four squares, GitHub's one-colour mark in the text colour.

const fills = (svg: Element) => [...svg.querySelectorAll("[fill]")].map((node) => node.getAttribute("fill"));

describe("SocialSignInButtons marks", () => {
  it("shows Google in its four colours, Microsoft's four squares and GitHub in the text colour", () => {
    const { getByRole } = render(<SocialSignInButtons providers={["google", "microsoft", "github"]} opening={null} busy={false} onPick={() => {}} />);
    const mark = (name: string) => getByRole("button", { name }).querySelector("svg")!;

    expect(fills(mark("Continue with Google"))).toEqual(["#EA4335", "#4285F4", "#FBBC05", "#34A853"]);
    expect(fills(mark("Continue with Microsoft"))).toEqual(["#F25022", "#7FBA00", "#00A4EF", "#FFB900"]);
    expect(mark("Continue with GitHub").getAttribute("fill")).toBe("currentColor");
    for (const name of ["Google", "Microsoft", "GitHub"]) {
      const svg = mark(`Continue with ${name}`);
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("class")).toBe("size-4");
    }
  });
});
