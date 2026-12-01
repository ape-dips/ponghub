import { describe, expect, it } from "vitest";
import { describeStreak, formatDateRangeSummary, numberFormatter } from "@/components/player-insights/formatters";

describe("player insights formatters", () => {
  it("returns null when date range is incomplete", () => {
    expect(formatDateRangeSummary(null, "2024-01-01")).toBeNull();
    expect(formatDateRangeSummary("2024-01-01", null)).toBeNull();
  });

  it("summarizes same-day ranges", () => {
    const summary = formatDateRangeSummary("2024-01-01T10:00:00Z", "2024-01-01T18:00:00Z");
    expect(summary?.isRange).toBe(false);
  });

  it("describes streaks with no wins", () => {
    expect(describeStreak(0, null, null)).toContain("Log wins");
  });

  it("describes single win", () => {
    const message = describeStreak(1, "2024-01-01T10:00:00Z", "2024-01-01T10:00:00Z");
    expect(message).toContain("Single win");
  });

  it("writes dates day first, like the rest of the app", () => {
    expect(describeStreak(4, "2026-01-15T10:00:00Z", "2026-01-15T12:00:00Z")).toBe("4 wins on 15 Jan 2026.");
  });

  it("writes ELO without a thousands separator, like the Leaderboard", () => {
    expect(numberFormatter.format(1062)).toBe("1062");
  });
});
