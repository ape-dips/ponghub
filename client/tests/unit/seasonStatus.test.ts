import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seasonStatus } from "@/lib/seasonStatus";
import { makeSeason } from "../fixtures/builders";

const leader = { id: 7, name: "Kari" };
const names = { 7: "Kari", 9: "Ola" };

describe("seasonStatus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-03T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("is nothing without a season or an end date", () => {
    expect(seasonStatus(null, leader, names)).toBeNull();
    expect(seasonStatus(makeSeason({ endDate: null }), leader, names)).toBeNull();
  });

  it("counts down while the season runs", () => {
    expect(seasonStatus(makeSeason({ endDate: "2026-02-13T13:00:00Z" }), leader, names)).toEqual({
      kind: "countdown",
      seasonNumber: 1,
      text: "10 days left",
    });
  });

  it("names the stored season winner once the season is over", () => {
    const season = makeSeason({ id: 4, endDate: "2026-02-01T00:00:00Z", seasonWinnerId: 9 });
    expect(seasonStatus(season, leader, names)).toEqual({ kind: "complete", seasonNumber: 4, winnerName: "Ola" });
  });

  it("names the top of the Leaderboard when no winner is stored yet", () => {
    const season = makeSeason({ id: 4, endDate: "2026-02-01T00:00:00Z" });
    expect(seasonStatus(season, leader, names)).toEqual({ kind: "complete", seasonNumber: 4, winnerName: "Kari" });
    expect(seasonStatus(season, null, names)).toEqual({ kind: "complete", seasonNumber: 4, winnerName: null });
  });
});
