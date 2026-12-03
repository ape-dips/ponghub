// One date format for the whole UI (#189): day before month, short month name,
// 24-hour time. "2 Feb 2026" and "2 Feb 2026, 21:16".
// Pure and client-importable. `timeZone` is for tests; the UI uses local time.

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
