import { describe, expect, it } from "vitest";
import {
  buildEloChartData,
  filterEloHistory,
  type EloTimelinePointLike,
} from "@/app/components/player-insights/eloHistory";

const makePoint = (playedAt: string | null, rating: number): EloTimelinePointLike => ({
  playedAt,
  rating,
  opponentName: null,
  result: playedAt ? "win" : "initial",
  score: null,
});

const makeInitialPoint = (playedAt: string, rating: number): EloTimelinePointLike => ({
  playedAt,
  rating,
  opponentName: null,
  result: "initial",
  score: null,
});

describe("filterEloHistory", () => {
  it("keeps all points for all/all", () => {
    const history = [
      makePoint(null, 1000),
      makePoint("2026-02-01T10:00:00Z", 1010),
      makePoint("2026-02-02T10:00:00Z", 1020),
    ];
    const result = filterEloHistory(history, "all", "all", new Date("2026-02-03T12:00:00Z"));
    expect(result).toHaveLength(3);
  });

  it("adds a baseline point for range filters", () => {
    const history = [
      makePoint(null, 1000),
      makePoint("2026-02-01T10:00:00Z", 1010),
      makePoint("2026-02-03T09:00:00Z", 990),
    ];
    const result = filterEloHistory(history, "day", "all", new Date("2026-02-03T12:00:00Z"));
    expect(result[0]).toEqual(history[1]);
    expect(result).toHaveLength(2);
  });

  it("does not duplicate the earliest point when the initial rating has a timestamp", () => {
    const history = [
      makeInitialPoint("2026-02-01T08:00:00Z", 1000),
      makePoint("2026-02-02T09:00:00Z", 1015),
    ];
    const result = filterEloHistory(history, "month", "all", new Date("2026-02-15T12:00:00Z"));
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual(history[0]);
  });

  it("respects limit size with baseline", () => {
    const history = Array.from({ length: 30 }, (_, index) =>
      makePoint(`2026-02-${String(index + 1).padStart(2, "0")}T10:00:00Z`, 1000 + index),
    );
    const result = filterEloHistory(history, "all", 10, new Date("2026-03-01T12:00:00Z"));
    expect(result).toHaveLength(11);
  });
});

describe("buildEloChartData", () => {
  it("returns a point for each history entry with sequential xValue", () => {
    const history = [
      makePoint(null, 1000),
      makePoint("2026-02-01T10:00:00Z", 1010),
      makePoint("2026-02-02T10:00:00Z", 980),
    ];
    const data = buildEloChartData(history, () => "Label");
    expect(data).toHaveLength(history.length);
    expect(data.map((point) => point.xValue)).toEqual([0, 1, 2]);
  });
});