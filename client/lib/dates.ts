// One date format for the whole UI (#189): day before month, short month name,
// 24-hour time. "2 Feb 2026" and "2 Feb 2026, 21:16".
// Pure and client-importable. Times read in the league's time zone (`LEAGUE_TIME_ZONE`, #452) unless
// a `timeZone` is given, so the server and every browser render the same text.

import { LEAGUE_TIME_ZONE } from "@/lib/config";

const LOCALE = "en-GB";

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const timeFormatters = new Map<string, Intl.DateTimeFormat>();

const cached = (cache: Map<string, Intl.DateTimeFormat>, timeZone: string, options: Intl.DateTimeFormatOptions) => {
  let formatter = cache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(LOCALE, { ...options, timeZone });
    cache.set(timeZone, formatter);
  }
  return formatter;
};

/** "2 Feb 2026" */
export function formatDate(value: string | Date, timeZone: string = LEAGUE_TIME_ZONE): string {
  return cached(dateFormatters, timeZone, { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

/** "21:16" */
export function formatTime(value: string | Date, timeZone: string = LEAGUE_TIME_ZONE): string {
  return cached(timeFormatters, timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
}

/**
 * "2 Feb 2026, 21:16". Joined by hand: ICU versions differ on the separator
 * ("," or " at "), and server and browser must render the same text.
 */
export function formatDateTime(value: string | Date, timeZone: string = LEAGUE_TIME_ZONE): string {
  return `${formatDate(value, timeZone)}, ${formatTime(value, timeZone)}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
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

/**
 * The heading over a day's matches, read in the league's zone like everything else:
 * "Today", "Yesterday", "Sat 19 Dec", and with the year when it isn't `now`'s year
 * ("Fri 19 Dec 2025"). `now` comes from the server (no Date.now() during render).
 */
export function formatDayHeading(value: string | Date, now: number, timeZone: string = LEAGUE_TIME_ZONE): string {
  const daysAgo = localDayNumber(new Date(now), timeZone) - localDayNumber(value, timeZone);
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  const parts = partsIn(value, timeZone);
  const heading = `${parts.weekday} ${parts.day} ${MONTHS[Number(parts.month) - 1]}`;
  return parts.year === partsIn(new Date(now), timeZone).year ? heading : `${heading} ${parts.year}`;
}

/** The calendar day in a time zone as a running number, so two moments' difference is whole days. */
export function localDayNumber(value: string | Date, timeZone: string = LEAGUE_TIME_ZONE): number {
  const parts = partsIn(value, timeZone);
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000;
}
