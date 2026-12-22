// One date format for the whole UI (#189): day before month, short month name,
// 24-hour time. "2 Feb 2026" and "2 Feb 2026, 21:16".
// Pure and client-importable. `timeZone` is for tests; the UI uses local time.

import { LEAGUE_TIME_ZONE } from "@/lib/config";

const LOCALE = "en-GB";

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const timeFormatters = new Map<string, Intl.DateTimeFormat>();

const cached = (cache: Map<string, Intl.DateTimeFormat>, timeZone: string | undefined, options: Intl.DateTimeFormatOptions) => {
  const key = timeZone ?? "";
  let formatter = cache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(LOCALE, { ...options, timeZone });
    cache.set(key, formatter);
  }
  return formatter;
};

/** "2 Feb 2026" */
export function formatDate(value: string | Date, timeZone?: string): string {
  return cached(dateFormatters, timeZone, { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

/** "21:16" */
export function formatTime(value: string | Date, timeZone?: string): string {
  return cached(timeFormatters, timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
}

/**
 * "2 Feb 2026, 21:16". Joined by hand: ICU versions differ on the separator
 * ("," or " at "), and server and browser must render the same text.
 */
export function formatDateTime(value: string | Date, timeZone?: string): string {
  return `${formatDate(value, timeZone)}, ${formatTime(value, timeZone)}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const partFormatters = new Map<string, Intl.DateTimeFormat>();

const partsIn = (value: string | Date, timeZone: string) => {
  let formatter = partFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      hourCycle: "h23",
    });
    partFormatters.set(timeZone, formatter);
  }
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(value))) parts[part.type] = part.value;
  return parts;
};

/**
 * The weekday (0 = Sunday) and hour (0-23) a moment falls on in a time zone, the
 * league's by default. The same answer on the server and in every browser.
 */
export function localDayAndHour(
  value: string | Date,
  timeZone: string = LEAGUE_TIME_ZONE,
): { day: number; hour: number } {
  const parts = partsIn(value, timeZone);
  return { day: WEEKDAYS.indexOf(parts.weekday), hour: Number(parts.hour) % 24 };
}

/** The calendar day in a time zone as a running number, so two moments' difference is whole days. */
export function localDayNumber(value: string | Date, timeZone: string = LEAGUE_TIME_ZONE): number {
  const parts = partsIn(value, timeZone);
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000;
}
