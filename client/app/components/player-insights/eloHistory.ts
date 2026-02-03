export type EloHistoryRange = "all" | "day" | "week" | "month";
export type EloHistoryLimit = 10 | 20 | 50 | "all";

export type EloTimelinePointLike = {
  rating: number;
  playedAt: string | null;
  opponentName: string | null;
  result: "initial" | "win" | "loss";
  score: [number, number] | null;
};

export type EloChartDatumLike = {
  xValue: number;
  label: string;
  rating: number;
  ratingDelta: number;
  opponentName: string | null;
  result: "initial" | "win" | "loss";
  playedAt: string | null;
  score: [number, number] | null;
};

const getRangeStart = (range: EloHistoryRange, now: Date): Date | null => {
  if (range === "all") {
    return null;
  }
  if (range === "day") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  if (range === "week") {
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = startOfWeek.getDay();
    const diff = (day + 6) % 7;
    startOfWeek.setDate(startOfWeek.getDate() - diff);
    return startOfWeek;
  }
  return new Date(now.getFullYear(), now.getMonth(), 1);
};

export const filterEloHistory = (
  history: EloTimelinePointLike[],
  range: EloHistoryRange,
  limit: EloHistoryLimit,
  now: Date = new Date(),
): EloTimelinePointLike[] => {
  if (history.length === 0) {
    return [];
  }

  const rangeStart = getRangeStart(range, now);
  const filteredByRange = rangeStart
    ? history.filter((point) => point.playedAt && new Date(point.playedAt) >= rangeStart)
    : [...history];

  if (rangeStart) {
    const baseline = [...history]
      .filter((point) => point.playedAt && new Date(point.playedAt) < rangeStart)
      .slice(-1);
    if (baseline.length > 0) {
      filteredByRange.unshift(baseline[0]);
    } else if (
      history[0] &&
      (filteredByRange.length === 0 || filteredByRange[0] !== history[0])
    ) {
      filteredByRange.unshift(history[0]);
    }
  }

  if (limit === "all") {
    return filteredByRange;
  }

  const sliceSize = Math.min(filteredByRange.length, limit + 1);
  return filteredByRange.slice(-sliceSize);
};

export const buildEloChartData = (
  history: EloTimelinePointLike[],
  formatLabel: (playedAt: string | null, result: "initial" | "win" | "loss") => string,
): EloChartDatumLike[] => {
  if (history.length === 0) {
    return [];
  }

  return history.map((point, index) => {
    const previous = index > 0 ? history[index - 1] : null;
    const ratingDelta = previous ? point.rating - previous.rating : 0;
    return {
      xValue: index,
      label: formatLabel(point.playedAt, point.result),
      rating: Math.round(point.rating),
      ratingDelta,
      opponentName: point.opponentName,
      result: point.result,
      playedAt: point.playedAt,
      score: point.score,
    } satisfies EloChartDatumLike;
  });
};