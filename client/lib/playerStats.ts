import { INITIAL_RATING, getAdjustedKFactor } from "./elo";
import type { MatchRecord, MmrConfig, Player, PlayerMatchup } from "./types";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export type OpponentInsight = {
  opponentId: number;
  opponentName: string;
  wins: number;
  losses: number;
  total: number;
  opponentWinRate: number;
  lastPlayedAt: string | null;
};

export type HeadToHeadEntry = {
  opponentId: number;
  opponentName: string;
  wins: number;
  losses: number;
  total: number;
  lastPlayedAt: string | null;
};

export type EloTimelinePoint = {
  matchId: number;
  playedAt: string;
  rating: number;
  opponentId: number | null;
  opponentName: string | null;
  result: "initial" | "win" | "loss";
  score: [number, number] | null;
};

export type PlayerInsights = {
  player: Player;
  totalMatches: number;
  wins: number;
  losses: number;
  winRate: number;
  currentRating: number;
  bestRating: number;
  worstRating: number;
  dominators: OpponentInsight[];
  victims: OpponentInsight[];
  headToHead: HeadToHeadEntry[];
  eloHistory: EloTimelinePoint[];
  recentPerformance: {
    wins: number;
    losses: number;
    matches: number;
    winRate: number;
  };
  uniqueOpponents: number;
  longestWinStreak: {
    count: number;
    start: string | null;
    end: string | null;
  };
  dayOfWeekCounts: Array<{
    day: number;
    count: number;
  }>;
  hourlyDistribution: Array<{
    hour: number;
    count: number;
  }>;
};

export function computePlayerInsights(
  playerId: number,
  players: Player[],
  matches: MatchRecord[],
  matchups?: PlayerMatchup[],
  mmrConfig?: MmrConfig,
): PlayerInsights | null {
  const player = players.find((candidate) => candidate.id === playerId);
  if (!player) {
    return null;
  }

  const playerIndex = new Map(players.map((item) => [item.id, item] as const));
  const sortedMatches = [...matches].sort(
    (a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime(),
  );

  const playerMatches = sortedMatches.filter((match) => match.players.includes(playerId));

  let wins = 0;
  let losses = 0;
  let opponentRecords = new Map<number, OpponentInsight>();
  const suppliedMatchups = Array.isArray(matchups) ? matchups : null;
  const dayBuckets = Array.from({ length: 7 }, () => 0);
  const hourBuckets = Array.from({ length: 24 }, () => 0);

  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  let recentWins = 0;
  let recentLosses = 0;

  let currentStreakCount = 0;
  let currentStreakStart: string | null = null;
  let bestStreakCount = 0;
  let bestStreakStart: string | null = null;
  let bestStreakEnd: string | null = null;

  for (const match of playerMatches) {
    const opponentId = match.players[0] === playerId ? match.players[1] : match.players[0];
    const opponent = playerIndex.get(opponentId);
    if (!opponent) {
      continue;
    }

    const didWin = match.winner === playerId;
    if (didWin) {
      wins += 1;
    } else {
      losses += 1;
    }

    const playedDate = new Date(match.recorded_at);
    const playedTime = playedDate.getTime();
    if (!Number.isNaN(playedTime)) {
      const dayIndex = playedDate.getDay();
      const hourIndex = playedDate.getHours();
      if (dayIndex >= 0 && dayIndex < dayBuckets.length) {
        dayBuckets[dayIndex] += 1;
      }
      if (hourIndex >= 0 && hourIndex < hourBuckets.length) {
        hourBuckets[hourIndex] += 1;
      }

      if (playedTime >= sevenDaysAgo) {
        if (didWin) {
          recentWins += 1;
        } else {
          recentLosses += 1;
        }
      }
    }

    if (didWin) {
      if (currentStreakCount === 0) {
        currentStreakStart = match.recorded_at;
      }
      currentStreakCount += 1;
      if (currentStreakCount > bestStreakCount) {
        bestStreakCount = currentStreakCount;
        bestStreakStart = currentStreakStart;
        bestStreakEnd = match.recorded_at;
      }
    } else {
      currentStreakCount = 0;
      currentStreakStart = null;
    }

    if (!suppliedMatchups) {
      const existing = opponentRecords.get(opponentId) ?? {
        opponentId,
        opponentName: opponent.name,
        wins: 0,
        losses: 0,
        total: 0,
        opponentWinRate: 0,
        lastPlayedAt: null,
      } satisfies OpponentInsight;

      const updated = {
        ...existing,
        wins: existing.wins + (didWin ? 1 : 0),
        losses: existing.losses + (didWin ? 0 : 1),
        total: existing.total + 1,
        opponentWinRate:
          existing.losses + (didWin ? 0 : 1) === 0
            ? 0
            : (existing.losses + (didWin ? 0 : 1)) /
              (existing.total + 1),
        lastPlayedAt: match.recorded_at,
      } satisfies OpponentInsight;

      opponentRecords.set(opponentId, updated);
    }
  }

  if (suppliedMatchups) {
    opponentRecords = new Map(
      suppliedMatchups.map((record) => {
        const total = record.total;
        return [
          record.opponentId,
          {
            opponentId: record.opponentId,
            opponentName: record.opponentName,
            wins: record.wins,
            losses: record.losses,
            total,
            opponentWinRate: total > 0 ? record.losses / total : 0,
            lastPlayedAt: record.lastPlayedAt,
          } satisfies OpponentInsight,
        ];
      }),
    );
  }

  const totalMatches = wins + losses;
  const winRate = totalMatches > 0 ? wins / totalMatches : 0;
  const recentMatches = recentWins + recentLosses;
  const recentWinRate = recentMatches > 0 ? recentWins / recentMatches : 0;

  const eloHistory = buildEloTimeline(playerId, players, sortedMatches, mmrConfig);
  const ratingSamples = eloHistory.length > 0
    ? eloHistory.map((point) => point.rating)
    : [mmrConfig?.initialRating ?? INITIAL_RATING];

  const currentRating = ratingSamples[ratingSamples.length - 1] ?? (mmrConfig?.initialRating ?? INITIAL_RATING);
  const bestRating = Math.max(...ratingSamples);
  const worstRating = Math.min(...ratingSamples);

  const headToHead = [...opponentRecords.values()]
    .filter((record) => record.total > 0)
    .map((record) => ({
      opponentId: record.opponentId,
      opponentName: record.opponentName,
      wins: record.wins,
      losses: record.losses,
      total: record.total,
      lastPlayedAt: record.lastPlayedAt,
    } satisfies HeadToHeadEntry));

  const records = [...opponentRecords.values()].sort((a, b) =>
    collator.compare(a.opponentName, b.opponentName),
  );

  const uniqueOpponents = records.length;

  const dominators = records
    .filter((record) => record.total >= 2 && record.losses > record.wins)
    .map((record) => ({
      ...record,
      opponentWinRate: record.total > 0 ? record.losses / record.total : 0,
    }))
    .sort((a, b) => {
      if (b.opponentWinRate !== a.opponentWinRate) {
        return b.opponentWinRate - a.opponentWinRate;
      }
      if (b.total !== a.total) {
        return b.total - a.total;
      }
      return collator.compare(a.opponentName, b.opponentName);
    })
    .slice(0, 3);

  const victims = records
    .filter((record) => record.total >= 2 && record.wins > record.losses)
    .map((record) => ({
      ...record,
      opponentWinRate: record.total > 0 ? record.wins / record.total : 0,
    }))
    .sort((a, b) => {
      if (b.opponentWinRate !== a.opponentWinRate) {
        return b.opponentWinRate - a.opponentWinRate;
      }
      if (b.total !== a.total) {
        return b.total - a.total;
      }
      return collator.compare(a.opponentName, b.opponentName);
    })
    .slice(0, 3);

  return {
    player,
    totalMatches,
    wins,
    losses,
    winRate,
    currentRating,
    bestRating,
    worstRating,
    dominators,
    victims,
    headToHead,
    eloHistory,
    recentPerformance: {
      wins: recentWins,
      losses: recentLosses,
      matches: recentMatches,
      winRate: recentWinRate,
    },
    uniqueOpponents,
    longestWinStreak: {
      count: bestStreakCount,
      start: bestStreakStart,
      end: bestStreakEnd,
    },
    dayOfWeekCounts: dayBuckets.map((count, day) => ({ day, count })),
    hourlyDistribution: hourBuckets.map((count, hour) => ({ hour, count })),
  } satisfies PlayerInsights;
}

function buildEloTimeline(
  trackedPlayerId: number,
  players: Player[],
  matches: MatchRecord[],
  mmrConfig?: MmrConfig,
): EloTimelinePoint[] {
  if (matches.length === 0) {
    return [];
  }

  const ratings = new Map<number, number>();
  const initialRating = mmrConfig?.initialRating ?? INITIAL_RATING;
  for (const player of players) {
    ratings.set(player.id, initialRating);
  }
  const playerIndex = new Map(players.map((player) => [player.id, player] as const));

  const timeline: EloTimelinePoint[] = [];

  const sortedMatches = [...matches].sort(
    (a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime(),
  );

  timeline.push({
    matchId: -1,
    playedAt: sortedMatches[0]?.recorded_at ?? "",
    rating: ratings.get(trackedPlayerId) ?? initialRating,
    opponentId: null,
    opponentName: null,
    result: "initial",
    score: null,
  });

  for (const match of sortedMatches) {
    const [playerOneId, playerTwoId] = match.players;
    const ratingOne = ratings.get(playerOneId) ?? initialRating;
    const ratingTwo = ratings.get(playerTwoId) ?? initialRating;

    const expectedOne = 1 / (1 + 10 ** ((ratingTwo - ratingOne) / 400));
    const expectedTwo = 1 - expectedOne;

    const resultOne = match.winner === playerOneId ? 1 : 0;
    const resultTwo = 1 - resultOne;

    const adjustedK = getAdjustedKFactor(match.scores, mmrConfig);

    const updatedRatingOne = ratingOne + adjustedK * (resultOne - expectedOne);
    const updatedRatingTwo = ratingTwo + adjustedK * (resultTwo - expectedTwo);

    ratings.set(playerOneId, updatedRatingOne);
    ratings.set(playerTwoId, updatedRatingTwo);

    if (match.players.includes(trackedPlayerId)) {
      const isPlayerOne = trackedPlayerId === playerOneId;
      const opponentId = isPlayerOne ? playerTwoId : playerOneId;
      const opponent = playerIndex.get(opponentId);
      const ratingAfter = isPlayerOne ? updatedRatingOne : updatedRatingTwo;
      const scoreFor = isPlayerOne ? match.scores[0] : match.scores[1];
      const scoreAgainst = isPlayerOne ? match.scores[1] : match.scores[0];

      timeline.push({
        matchId: match.id,
        playedAt: match.recorded_at,
        rating: ratingAfter,
        opponentId,
        opponentName: opponent?.name ?? "Unknown",
        result: match.winner === trackedPlayerId ? "win" : "loss",
        score: [scoreFor, scoreAgainst],
      });
    }
  }

  return timeline;
}
