import { INITIAL_RATING, getAdjustedKFactor } from "./elo";
import type {
  HeadToHeadStats,
  Match,
  MmrConfig,
  Player,
  PlayerMatchup,
  PlayerMatchupStats,
} from "./types";

export type MatchupSnapshot = {
  wins: number;
  losses: number;
  lastPlayedAt: string | null;
  lastMatchId: number | null;
};

function scoresByPlayer(match: Match): Record<number, number> {
  const mapping: Record<number, number> = {};
  match.playerIds.forEach((playerId, index) => {
    mapping[playerId] = Number(match.scores[index] ?? 0) || 0;
  });
  return mapping;
}

export function buildPlayerMatchups(playerId: number, matches: Match[]): Record<string, MatchupSnapshot> {
  const matchups: Record<string, MatchupSnapshot> = {};
  for (const match of matches) {
    if (!match.playerIds.includes(playerId) || match.playerIds.length !== 2) continue;
    const opponentId = match.playerIds.find((id) => id !== playerId);
    if (!opponentId) continue;

    const opponentKey = String(opponentId);
    const record = matchups[opponentKey] ?? { wins: 0, losses: 0, lastPlayedAt: null, lastMatchId: null };
    const didWin = match.winnerId === playerId;
    record.wins += didWin ? 1 : 0;
    record.losses += didWin ? 0 : 1;
    const playedAt = match.recordedAt;
    if (playedAt && (!record.lastPlayedAt || playedAt > record.lastPlayedAt)) {
      record.lastPlayedAt = playedAt;
      record.lastMatchId = match.id;
    }
    matchups[opponentKey] = record;
  }
  return matchups;
}

export function buildPlayerStats(
  playerId: number,
  matches: Match[],
  players: Player[],
): PlayerMatchupStats {
  const playerMatches = matches.filter((match) => match.playerIds.includes(playerId));
  const wins = playerMatches.filter((match) => match.winnerId === playerId).length;
  const losses = playerMatches.length - wins;

  let lastGame: PlayerMatchupStats["lastGame"] = null;
  if (playerMatches.length > 0) {
    const mostRecent = [...playerMatches].sort((a, b) =>
      a.recordedAt.localeCompare(b.recordedAt),
    )[playerMatches.length - 1];
    const opponentId = mostRecent.playerIds.find((id) => id !== playerId);
    const opponent = opponentId ? players.find((p) => p.id === opponentId) : undefined;
    const scores = scoresByPlayer(mostRecent);
    lastGame = {
      matchId: mostRecent.id,
      playedAt: mostRecent.recordedAt,
      opponent: opponent ?? null,
      didWin: mostRecent.winnerId === playerId,
      playerScore: scores[playerId] ?? null,
      opponentScore: opponentId !== undefined ? (scores[opponentId] ?? null) : null,
    };
  }

  return { wins, losses, lastGame };
}

export function buildHeadToHead(
  playerOneId: number,
  playerTwoId: number,
  matches: Match[],
  getPlayerName: (id: number) => string | undefined,
): HeadToHeadStats {
  const meetings = matches.filter((match) => {
    const set = new Set(match.playerIds);
    return set.size === 2 && set.has(playerOneId) && set.has(playerTwoId);
  });

  const playerOneWins = meetings.filter((match) => match.winnerId === playerOneId).length;
  const playerTwoWins = meetings.filter((match) => match.winnerId === playerTwoId).length;

  let lastGame: HeadToHeadStats["lastGame"] = null;
  if (meetings.length > 0) {
    const mostRecent = [...meetings].sort((a, b) =>
      a.recordedAt.localeCompare(b.recordedAt),
    )[meetings.length - 1];
    const scores = scoresByPlayer(mostRecent);
    const winnerId = mostRecent.winnerId;
    lastGame = {
      matchId: mostRecent.id,
      playedAt: mostRecent.recordedAt,
      winnerId,
      winnerName: getPlayerName(winnerId) ?? "Unknown",
      scores: [scores[playerOneId] ?? 0, scores[playerTwoId] ?? 0],
    };
  }

  const totalMatches = meetings.length;
  return {
    totalMatches,
    playerOneWins,
    playerTwoWins,
    playerOneWinRate: totalMatches > 0 ? playerOneWins / totalMatches : 0,
    playerTwoWinRate: totalMatches > 0 ? playerTwoWins / totalMatches : 0,
    lastGame,
  };
}

export function deriveStatsSnapshot(
  playerId: number,
  matches: Match[],
  players: Player[],
) {
  const computed = buildPlayerStats(playerId, matches, players);
  const matchups = buildPlayerMatchups(playerId, matches);
  return {
    matchesPlayed: computed.wins + computed.losses,
    wins: computed.wins,
    losses: computed.losses,
    matchups,
  };
}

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
  matches: Match[],
  matchups?: PlayerMatchup[],
  mmrConfig?: MmrConfig,
): PlayerInsights | null {
  const player = players.find((candidate) => candidate.id === playerId);
  if (!player) {
    return null;
  }

  const playerIndex = new Map(players.map((item) => [item.id, item] as const));
  const sortedMatches = [...matches].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );

  const playerMatches = sortedMatches.filter((match) => match.playerIds.includes(playerId));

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
    const opponentId = match.playerIds[0] === playerId ? match.playerIds[1] : match.playerIds[0];
    const opponent = playerIndex.get(opponentId);
    if (!opponent) {
      continue;
    }

    const didWin = match.winnerId === playerId;
    if (didWin) {
      wins += 1;
    } else {
      losses += 1;
    }

    const playedDate = new Date(match.recordedAt);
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
        currentStreakStart = match.recordedAt;
      }
      currentStreakCount += 1;
      if (currentStreakCount > bestStreakCount) {
        bestStreakCount = currentStreakCount;
        bestStreakStart = currentStreakStart;
        bestStreakEnd = match.recordedAt;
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
        lastPlayedAt: match.recordedAt,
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
  matches: Match[],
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
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );

  timeline.push({
    matchId: -1,
    playedAt: sortedMatches[0]?.recordedAt ?? "",
    rating: ratings.get(trackedPlayerId) ?? initialRating,
    opponentId: null,
    opponentName: null,
    result: "initial",
    score: null,
  });

  for (const match of sortedMatches) {
    const [playerOneId, playerTwoId] = match.playerIds;
    const ratingOne = ratings.get(playerOneId) ?? initialRating;
    const ratingTwo = ratings.get(playerTwoId) ?? initialRating;

    const expectedOne = 1 / (1 + 10 ** ((ratingTwo - ratingOne) / 400));
    const expectedTwo = 1 - expectedOne;

    const resultOne = match.winnerId === playerOneId ? 1 : 0;
    const resultTwo = 1 - resultOne;

    const adjustedK = getAdjustedKFactor(match.scores, mmrConfig);

    const updatedRatingOne = ratingOne + adjustedK * (resultOne - expectedOne);
    const updatedRatingTwo = ratingTwo + adjustedK * (resultTwo - expectedTwo);

    ratings.set(playerOneId, updatedRatingOne);
    ratings.set(playerTwoId, updatedRatingTwo);

    if (match.playerIds.includes(trackedPlayerId)) {
      const isPlayerOne = trackedPlayerId === playerOneId;
      const opponentId = isPlayerOne ? playerTwoId : playerOneId;
      const opponent = playerIndex.get(opponentId);
      const ratingAfter = isPlayerOne ? updatedRatingOne : updatedRatingTwo;
      const scoreFor = isPlayerOne ? match.scores[0] : match.scores[1];
      const scoreAgainst = isPlayerOne ? match.scores[1] : match.scores[0];

      timeline.push({
        matchId: match.id,
        playedAt: match.recordedAt,
        rating: ratingAfter,
        opponentId,
        opponentName: opponent?.name ?? "Unknown",
        result: match.winnerId === trackedPlayerId ? "win" : "loss",
        score: [scoreFor, scoreAgainst],
      });
    }
  }

  return timeline;
}
