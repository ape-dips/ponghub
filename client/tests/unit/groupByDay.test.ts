import { describe, expect, it } from "vitest";
import { groupByDay } from "@/components/match-history/groupByDay";
import { makeMatch } from "@/tests/fixtures/builders";

// #434: History's rows sit under a heading per day, newest first.

const now = new Date("2026-12-21T12:00:00Z").getTime();
const at = (id: number, recordedAt: string) => makeMatch({ id, playerIds: [1, 2], winnerId: 1, recordedAt });

describe("groupByDay", () => {
  it("is empty for no matches", () => {
    expect(groupByDay([], now)).toEqual([]);
  });

  it("groups neighbouring matches of one league day under one heading, in the given order", () => {
    const groups = groupByDay(
      [
        at(5, "2026-12-21T11:00:00Z"),
        at(4, "2026-12-20T23:30:00Z"), // 00:30 on the 21st in Oslo
        at(3, "2026-12-20T10:00:00Z"),
        at(2, "2026-12-19T10:00:00Z"),
        at(1, "2025-12-19T10:00:00Z"),
      ],
      now,
    );
    expect(groups.map((g) => [g.heading, g.matches.map((m) => m.id)])).toEqual([
      ["Today", [5, 4]],
      ["Yesterday", [3]],
      ["Sat 19 Dec", [2]],
      ["Fri 19 Dec 2025", [1]],
    ]);
  });

  it("gives each group a key that is unique per day", () => {
    const groups = groupByDay([at(2, "2026-12-21T11:00:00Z"), at(1, "2026-12-19T10:00:00Z")], now);
    expect(new Set(groups.map((g) => g.key)).size).toBe(2);
  });

  it("keeps a day that continues past a page boundary under one heading", () => {
    const all = [
      at(4, "2026-12-21T11:00:00Z"),
      at(3, "2026-12-21T10:00:00Z"),
      at(2, "2026-12-21T09:00:00Z"),
      at(1, "2026-12-20T09:00:00Z"),
    ];
    // The list groups what it shows: after the first page of 2, then after the second page of 4.
    expect(groupByDay(all.slice(0, 2), now).map((g) => [g.heading, g.matches.length])).toEqual([["Today", 2]]);
    expect(groupByDay(all.slice(0, 3), now).map((g) => [g.heading, g.matches.length])).toEqual([["Today", 3]]);
    expect(groupByDay(all, now).map((g) => [g.heading, g.matches.length])).toEqual([
      ["Today", 3],
      ["Yesterday", 1],
    ]);
  });
});
