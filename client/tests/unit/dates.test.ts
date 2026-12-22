import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatDayHeading, formatTime, localDayAndHour, localDayNumber } from "@/lib/dates";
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

describe("date formatting defaults", () => {
  it("reads the league's time zone when none is given, whatever the process's zone, on a 24-hour clock", () => {
    // 23:30 UTC on 2 Feb is 00:30 on 3 Feb in Oslo; UTC and a US zone would say 2 Feb.
    const iso = "2026-02-02T23:30:00Z";
    expect(formatDateTime(iso)).toBe("3 Feb 2026, 00:30");
    expect(formatDate(iso)).toBe("3 Feb 2026");
    expect(formatTime(iso)).toBe("00:30");
    expect(formatDateTime(iso)).toBe(formatDateTime(iso, LEAGUE_TIME_ZONE));
  });

  it("follows summer time by default (22:30 UTC in July is 00:30 the next day)", () => {
    expect(formatDateTime("2026-07-01T22:30:00Z")).toBe("2 Jul 2026, 00:30");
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

describe("formatDayHeading (#434)", () => {
  // Monday 21 Dec 2026, 13:00 in Oslo.
  const now = new Date("2026-12-21T12:00:00Z").getTime();

  it("says Today and Yesterday by the league's calendar day, not UTC's", () => {
    expect(formatDayHeading("2026-12-21T08:00:00Z", now)).toBe("Today");
    // 23:30 UTC on the 20th is 00:30 on the 21st in Oslo.
    expect(formatDayHeading("2026-12-20T23:30:00Z", now)).toBe("Today");
    expect(formatDayHeading("2026-12-20T10:00:00Z", now)).toBe("Yesterday");
    expect(formatDayHeading("2026-12-19T23:30:00Z", now)).toBe("Yesterday");
  });

  it("is weekday, day and short month for older days this year", () => {
    expect(formatDayHeading("2026-12-19T10:00:00Z", now)).toBe("Sat 19 Dec");
    expect(formatDayHeading("2026-03-02T10:00:00Z", now)).toBe("Mon 2 Mar");
  });

  it("adds the year only when it isn't this year", () => {
    expect(formatDayHeading("2025-12-19T10:00:00Z", now)).toBe("Fri 19 Dec 2025");
    // 23:30 UTC on 31 Dec is already New Year in Oslo.
    expect(formatDayHeading("2025-12-31T23:30:00Z", now)).toBe("Thu 1 Jan");
  });

  it("works out the year in the league's zone around New Year", () => {
    const newYear = new Date("2027-01-01T10:00:00Z").getTime();
    expect(formatDayHeading("2026-12-31T23:30:00Z", newYear)).toBe("Today");
    expect(formatDayHeading("2026-12-31T10:00:00Z", newYear)).toBe("Yesterday");
    expect(formatDayHeading("2026-12-30T10:00:00Z", newYear)).toBe("Wed 30 Dec 2026");
  });
});
