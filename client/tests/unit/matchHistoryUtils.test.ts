import { describe, expect, it } from "vitest";
import { getDayFilterRange } from "@/app/components/match-history/utils";

const buildExpectedStart = (value: Date) => {
  const next = new Date(value);
  next.setHours(0, 0, 0, 0);
  return next;
};

const addDays = (value: Date, amount: number) => {
  const next = new Date(value);
  next.setDate(next.getDate() + amount);
  return next;
};

describe("match history utils", () => {
  it("returns empty range for all", () => {
    const range = getDayFilterRange("all", new Date("2024-01-10T12:00:00Z"));
    expect(range.start).toBeUndefined();
    expect(range.end).toBeUndefined();
  });

  it("returns today range", () => {
    const now = new Date("2024-01-10T12:00:00Z");
    const start = buildExpectedStart(now);
    const range = getDayFilterRange("today", now);
    expect(range.start?.getTime()).toBe(start.getTime());
    expect(range.end?.getTime()).toBe(addDays(start, 1).getTime());
  });

  it("returns last7 range", () => {
    const now = new Date("2024-01-10T12:00:00Z");
    const start = buildExpectedStart(now);
    const range = getDayFilterRange("last7", now);
    expect(range.start?.getTime()).toBe(addDays(start, -6).getTime());
    expect(range.end?.getTime()).toBe(addDays(start, 1).getTime());
  });
});
