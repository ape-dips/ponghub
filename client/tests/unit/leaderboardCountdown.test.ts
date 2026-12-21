import { afterEach, describe, expect, it, vi } from "vitest";
import { formatSeasonCountdown } from "@/lib/formatters";

describe("formatSeasonCountdown", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns null for missing dates", () => {
    expect(formatSeasonCountdown(null)).toBeNull();
  });

  it("returns Season complete for past end dates", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-03T12:00:00Z"));
    expect(formatSeasonCountdown("2026-02-03T11:59:00Z")).toBe("Season complete");
  });

  it("returns days left for long windows", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-03T00:00:00Z"));
    expect(formatSeasonCountdown("2026-02-06T00:00:00Z")).toBe("3 days left");
  });

  it("returns hours left for mid windows", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-03T00:00:00Z"));
    expect(formatSeasonCountdown("2026-02-03T08:00:00Z")).toBe("8 hours left");
  });

  it("returns hours and minutes left for short windows, not a clock time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-03T00:00:00Z"));
    expect(formatSeasonCountdown("2026-02-03T02:30:00Z")).toBe("2 h 30 min left");
  });
});