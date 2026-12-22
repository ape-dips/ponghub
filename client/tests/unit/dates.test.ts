import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatTime, localDayAndHour, localDayNumber } from "@/lib/dates";
import { LEAGUE_TIME_ZONE } from "@/lib/config";

// #189: one format across the UI, day before month, 24-hour time.

describe("date formatting", () => {
  it("formats a date as day, short month, year", () => {
    expect(formatDate("2026-02-02T21:16:15.823Z", "UTC")).toBe("2 Feb 2026");
    expect(formatDate("2026-11-26T09:00:00Z", "UTC")).toBe("26 Nov 2026");
  });

  it("formats times on a 24-hour clock with two-digit hours", () => {
    expect(formatTime("2026-02-02T21:16:15.823Z", "UTC")).toBe("21:16");
    expect(formatTime("2026-02-02T00:05:00Z", "UTC")).toBe("00:05");
  });

  it("joins date and time with a comma", () => {
    expect(formatDateTime("2026-02-02T21:16:15.823Z", "UTC")).toBe("2 Feb 2026, 21:16");
  });

  it("uses the given time zone, so the day can change", () => {
    expect(formatDateTime("2026-02-02T23:30:00Z", "Europe/Oslo")).toBe("3 Feb 2026, 00:30");
  });

  it("accepts Date objects", () => {
    expect(formatDate(new Date("2026-02-02T12:00:00Z"), "UTC")).toBe("2 Feb 2026");
  });
});

describe("date formatting in local time", () => {
  it("uses the local zone when none is given, on a 24-hour clock", () => {
    const iso = "2026-02-02T21:16:15.823Z";
    const formatted = formatDateTime(iso);
    expect(formatted).not.toMatch(/\b(?:AM|PM)\b/i);
    expect(formatted).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/);
    const localZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(formatted).toBe(formatDateTime(iso, localZone));
  });
});

describe("the league's time zone", () => {
  it("is Europe/Oslo", () => {
    expect(LEAGUE_TIME_ZONE).toBe("Europe/Oslo");
  });

  it("reads weekday and hour in Oslo, not UTC (23:30 UTC on a Monday is 00:30 Tuesday in winter)", () => {
    expect(localDayAndHour("2024-01-01T23:30:00Z")).toEqual({ day: 2, hour: 0 });
  });

  it("follows summer time (22:30 UTC on a Monday is 00:30 Tuesday in Oslo)", () => {
    expect(localDayAndHour("2024-07-01T22:30:00Z")).toEqual({ day: 2, hour: 0 });
    expect(localDayAndHour("2024-07-01T21:59:00Z")).toEqual({ day: 1, hour: 23 });
  });

  it("takes any zone, with Sunday as 0", () => {
    expect(localDayAndHour("2024-01-07T12:00:00Z", "UTC")).toEqual({ day: 0, hour: 12 });
  });

  it("counts calendar days in Oslo", () => {
    expect(localDayNumber("2024-01-01T23:30:00Z") - localDayNumber("2024-01-01T10:00:00Z")).toBe(1);
    expect(localDayNumber("2024-01-01T23:30:00Z", "UTC") - localDayNumber("2024-01-01T10:00:00Z", "UTC")).toBe(0);
  });
});
