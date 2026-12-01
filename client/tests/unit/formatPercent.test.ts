import { describe, expect, it } from "vitest";
import { formatPercent } from "@/lib/formatters";

describe("formatPercent", () => {
  it("shows whole-number percentages", () => {
    expect(formatPercent(0.75)).toBe("75%");
    expect(formatPercent(1 / 3)).toBe("33%");
    expect(formatPercent(2 / 3)).toBe("67%");
    expect(formatPercent(0.125)).toBe("13%");
  });

  it("shows exact zero and full marks as 0% and 100%", () => {
    expect(formatPercent(0)).toBe("0%");
    expect(formatPercent(1)).toBe("100%");
  });

  it("never rounds a loss away to 100% or a win away to 0%", () => {
    expect(formatPercent(249 / 250)).toBe("99%");
    expect(formatPercent(1 / 250)).toBe("1%");
  });

  it("treats a missing ratio as 0%", () => {
    expect(formatPercent(Number.NaN)).toBe("0%");
  });
});
