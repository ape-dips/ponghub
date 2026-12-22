import { formatDate } from "@/lib/dates";

const DEFAULT_LOCALE = "en-US";
/** Chart axis labels read day first ("15 Jan"), as lib/dates does. */
const DATE_LOCALE = "en-GB";

/** ELO and counts: whole numbers, no thousands separator ("1062", as on the Leaderboard). */
export const numberFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  maximumFractionDigits: 0,
  useGrouping: false,
});

export const chartDateFormatter = new Intl.DateTimeFormat(DATE_LOCALE, {
  month: "short",
  day: "numeric",
});

export const eloDeltaFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  signDisplay: "always",
  maximumFractionDigits: 0,
});

const weekdayFormatterLong = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  weekday: "long",
  timeZone: "UTC",
});

const weekdayFormatterShort = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  weekday: "short",
  timeZone: "UTC",
});

/** Hours on the 24-hour clock ("15:00"), as Norwegian players read them. */
const hourFormatter = new Intl.DateTimeFormat(DATE_LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

export const listFormatter = new Intl.ListFormat(DEFAULT_LOCALE, {
  style: "long",
  type: "conjunction",
});

const WEEKDAY_REFERENCE_DATES = Array.from({ length: 7 }, (_, index) => new Date(Date.UTC(2025, 0, 5 + index)));
const HOUR_REFERENCE_DATES = Array.from({ length: 24 }, (_, hour) => new Date(Date.UTC(2025, 0, 1, hour)));

export const WEEKDAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const ELO_CHART_MATCH_LIMIT = 20;
/** Below this many matches Insights hides the ELO filters and the weekday and hour charts: one match has nothing to filter or compare (#430). */
export const MIN_MATCHES_TO_FILTER = 2;

export function formatWeekday(dayIndex: number, style: "long" | "short" = "long") {
  const reference = WEEKDAY_REFERENCE_DATES[dayIndex] ?? WEEKDAY_REFERENCE_DATES[0];
  return style === "short" ? weekdayFormatterShort.format(reference) : weekdayFormatterLong.format(reference);
}

export function formatHour(hour: number) {
  const reference = HOUR_REFERENCE_DATES[hour] ?? HOUR_REFERENCE_DATES[0];
  return hourFormatter.format(reference);
}

export function formatDateRangeSummary(start: string | null, end: string | null) {
  if (!start || !end) {
    return null;
  }

  const startDate = new Date(start);
  const endDate = new Date(end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return null;
  }

  const sameDay = startDate.toDateString() === endDate.toDateString();
  const label = sameDay
    ? formatDate(startDate)
    : `${formatDate(startDate)} – ${formatDate(endDate)}`;

  return {
    label,
    isRange: !sameDay,
  } as const;
}

export function describeStreak(count: number, start: string | null, end: string | null) {
  if (count === 0) {
    return "No wins yet";
  }

  const wins = count === 1 ? "1 win" : `${count} wins`;
  const rangeSummary = formatDateRangeSummary(start, end);
  return rangeSummary ? `${wins}, ${rangeSummary.label}` : wins;
}
