import { describe, expect, it } from "vitest";
import {
  describeStreak,
  formatDateRangeSummary,
  formatHour,
  numberFormatter,
} from "@/components/player-insights/formatters";

describe("player insights formatters", () => {
  it("returns null when date range is incomplete", () => {
    expect(formatDateRangeSummary(null, "2024-01-01")).toBeNull();
    expect(formatDateRangeSummary("2024-01-01", null)).toBeNull();
  });

  it("summarizes same-day ranges", () => {
    const summary = formatDateRangeSummary("2024-01-01T10:00:00Z", "2024-01-01T18:00:00Z");
    expect(summary?.isRange).toBe(false);
  });

  it("says plainly when there are no wins yet", () => {
    expect(describeStreak(0, null, null)).toBe("No wins yet");
  });

  it("describes a single win with its date", () => {
    expect(describeStreak(1, "2024-01-01T10:00:00Z", "2024-01-01T10:00:00Z")).toBe("1 win, 1 Jan 2024");
  });

  it("describes wins without dates", () => {
    expect(describeStreak(1, null, null)).toBe("1 win");
    expect(describeStreak(3, null, null)).toBe("3 wins");
  });

  it("writes dates day first, like the rest of the app", () => {
    expect(describeStreak(4, "2026-01-15T10:00:00Z", "2026-01-15T12:00:00Z")).toBe("4 wins, 15 Jan 2026");
  });

  it("describes a streak over several days as a range", () => {
    expect(describeStreak(5, "2026-01-12T10:00:00Z", "2026-01-15T12:00:00Z")).toBe("5 wins, 12 Jan 2026 – 15 Jan 2026");
  });

  it("writes hours on the 24-hour clock", () => {
    expect(formatHour(15)).toBe("15:00");
    expect(formatHour(9)).toBe("09:00");
  });

  it("writes ELO without a thousands separator, like the Leaderboard", () => {
    expect(numberFormatter.format(1062)).toBe("1062");
  });
});
