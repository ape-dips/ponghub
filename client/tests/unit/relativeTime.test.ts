import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "@/lib/formatters";

// Times on the Leaderboard's Recent activity: measured against a time the server
// passes in, with days counted in the league's time zone (Europe/Oslo).

describe("formatRelativeTime", () => {
  // 00:30 on 2 July in Oslo (summer time), still 1 July in UTC.
  const NOW = Date.parse("2026-07-01T22:30:00Z");
  const ago = (ms: number) => new Date(NOW - ms).toISOString();
  const MIN = 60_000;
  const HOUR = 60 * MIN;

  it("says just now, minutes and hours", () => {
    expect(formatRelativeTime(ago(30_000), NOW)).toBe("just now");
    expect(formatRelativeTime(ago(5 * MIN), NOW)).toBe("5 min ago");
    expect(formatRelativeTime(ago(3 * HOUR), NOW)).toBe("3 h ago");
    expect(formatRelativeTime(ago(23 * HOUR), NOW)).toBe("23 h ago");
  });

  it("says yesterday for the day before in Oslo", () => {
    // 00:15 on 1 July in Oslo, 24 h 15 min before 00:30 on 2 July.
    expect(formatRelativeTime("2026-06-30T22:15:00Z", NOW)).toBe("yesterday");
  });

  it("counts days in Oslo, not in UTC, near midnight", () => {
    // 23:30 on 30 June in Oslo is two calendar days before 00:30 on 2 July,
    // though only one day apart in UTC and 25 hours apart on the clock.
    expect(formatRelativeTime("2026-06-30T21:30:00Z", NOW)).toBe("2 days ago");
  });

  it("goes on to weeks", () => {
    expect(formatRelativeTime(ago(8 * 24 * HOUR), NOW)).toBe("1 week ago");
    expect(formatRelativeTime(ago(15 * 24 * HOUR), NOW)).toBe("2 weeks ago");
  });
});
