import type { DayFilterRange, DayFilterValue } from "./types";

export const DAY_FILTER_OPTIONS: Array<{ label: string; value: DayFilterValue }> = [
  { label: "Any day", value: "all" },
  { label: "Today", value: "today" },
  { label: "Yesterday", value: "yesterday" },
  { label: "Last 7 days", value: "last7" },
  { label: "Last 30 days", value: "last30" },
];

const startOfDay = (value: Date): Date => {
  const next = new Date(value);
  next.setHours(0, 0, 0, 0);
  return next;
};

const addDays = (value: Date, amount: number): Date => {
  const next = new Date(value);
  next.setDate(next.getDate() + amount);
  return next;
};

export const getDayFilterRange = (dayFilter: DayFilterValue, now = new Date()): DayFilterRange => {
  const todayStart = startOfDay(now);

  switch (dayFilter) {
    case "today": {
      return { start: todayStart, end: addDays(todayStart, 1) };
    }
    case "yesterday": {
      const start = addDays(todayStart, -1);
      return { start, end: todayStart };
    }
    case "last7": {
      const start = addDays(todayStart, -6);
      return { start, end: addDays(todayStart, 1) };
    }
    case "last30": {
      const start = addDays(todayStart, -29);
      return { start, end: addDays(todayStart, 1) };
    }
    default:
      return {};
  }
};

export const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(iso));
