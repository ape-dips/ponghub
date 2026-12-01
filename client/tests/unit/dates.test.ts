import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatTime } from "@/lib/dates";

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
