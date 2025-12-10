import type { MatchRecord, PlayerAchievementDefinition } from "./types";

export type AchievementDefinition = PlayerAchievementDefinition;

export type PlayerAchievement = AchievementDefinition & {
  unlocked: boolean;
  unlockedAt: string | null;
  progressCurrent?: number;
  progressTarget?: number;
};

type InternalAchievementState = {
  unlocked: boolean;
  unlockedAt: string | null;
  progressCurrent?: number;
  progressTarget?: number;
};

const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  {
    id: "paddle-slapper",
    name: "Paddle Slapper",
    description: "Shut out an opponent 11–0. Left them seeing ping stars.",
  },
  {
    id: "edge-lord",
    name: "Edge Lord",
    description: "Win by exactly two points three separate times.",
    target: 3,
  },
  {
    id: "deuce-goose",
    name: "Deuce Goose",
    description: "Take a match that went beyond deuce. Sweat, tears, and extra serves.",
  },
  {
    id: "hot-streak",
    name: "Hot Streak",
    description: "String together five wins in a row.",
    target: 5,
  },
  {
    id: "revenge-smash",
    name: "Revenge Smash",
    description: "Beat someone who beat you the last time you met.",
  },
  {
    id: "night-pong",
    name: "Night Pong",
    description: "Win three matches logged after 10 PM.",
    target: 3,
  },
  {
    id: "century-club",
    name: "Century Club",
    description: "Take part in 100 total matches.",
    target: 100,
  },
  {
    id: "match-maker",
    name: "Match Maker",
    description: "Face off against ten unique opponents.",
    target: 10,
  },
  {
    id: "streak-breaker",
    name: "Streak Breaker",
    description: "Hand a player their first loss after a five-game heater.",
  },
  {
    id: "trophy-hoarder",
    name: "Trophy Hoarder",
    description: "Collect five other achievements. Show-off.",
    target: 5,
  },
];

const NIGHT_PONG_START_HOUR = 22;
const EDGE_LORD_TARGET = 3;
const NIGHT_PONG_TARGET = 3;
const HOT_STREAK_TARGET = 5;
const MATCH_MAKER_TARGET = 10;
const CENTURY_CLUB_TARGET = 100;
const STREAK_BREAKER_STREAK = 5;
const TROPHY_HOARDER_TARGET = 5;

export function computePlayerAchievements(
  playerId: number,
  matches: MatchRecord[],
): PlayerAchievement[] {
  const sortedMatches = [...matches].sort(
    (a, b) => new Date(a.played_at).getTime() - new Date(b.played_at).getTime(),
  );

  const state = new Map<string, InternalAchievementState>(
    ACHIEVEMENT_DEFINITIONS.map((definition) => [
      definition.id,
      {
        unlocked: false,
        unlockedAt: null,
        progressCurrent: definition.target ? 0 : undefined,
        progressTarget: definition.target,
      },
    ]),
  );

  let matchesPlayed = 0;
  const uniqueOpponents = new Set<number>();
  let twoPointWinCount = 0;
  let lateNightWinCount = 0;
  let currentWinStreak = 0;
  let bestWinStreak = 0;
  let perfectWins = 0;
  let deuceWinCount = 0;
  let revengeWins = 0;
  let streakBreaks = 0;

  const lastResultByOpponent = new Map<number, "win" | "loss">();
  const winStreaksByPlayer = new Map<number, number>();

  for (const match of sortedMatches) {
    const [playerOneId, playerTwoId] = match.players;
    const winnerId = match.winner;
    const loserId = playerOneId === winnerId ? playerTwoId : playerOneId;

    const trackedPlayerInMatch = playerId === playerOneId || playerId === playerTwoId;

    if (trackedPlayerInMatch) {
      matchesPlayed += 1;
      updateProgress(state, "century-club", matchesPlayed, CENTURY_CLUB_TARGET, match.played_at);

      const opponentId = playerId === playerOneId ? playerTwoId : playerOneId;
      const sizeBefore = uniqueOpponents.size;
      uniqueOpponents.add(opponentId);
      if (uniqueOpponents.size !== sizeBefore) {
        updateProgress(state, "match-maker", uniqueOpponents.size, MATCH_MAKER_TARGET, match.played_at);
      }

      const isPlayerOne = playerOneId === playerId;
      const isWinner = winnerId === playerId;
      const scoreFor = isPlayerOne ? match.scores[0] : match.scores[1];
      const scoreAgainst = isPlayerOne ? match.scores[1] : match.scores[0];
      const margin = scoreFor - scoreAgainst;

      // Paddle Slapper
      if (isWinner && scoreAgainst === 0) {
        perfectWins += 1;
        unlock(state, "paddle-slapper", match.played_at, perfectWins);
      }

      // Edge Lord
      if (isWinner && margin === 2) {
        twoPointWinCount += 1;
        updateProgress(state, "edge-lord", twoPointWinCount, EDGE_LORD_TARGET, match.played_at);
      }

      // Deuce Goose
      if (isWinner && scoreFor >= 12 && scoreAgainst >= 10) {
        deuceWinCount += 1;
        unlock(state, "deuce-goose", match.played_at, deuceWinCount);
      }

      // Night Pong
      if (isWinner) {
        const playedAt = new Date(match.played_at);
        const hour = playedAt.getHours();
        if (hour >= NIGHT_PONG_START_HOUR) {
          lateNightWinCount += 1;
          updateProgress(state, "night-pong", lateNightWinCount, NIGHT_PONG_TARGET, match.played_at);
        }
      }

      // Hot Streak
      if (isWinner) {
        currentWinStreak += 1;
        if (currentWinStreak > bestWinStreak) {
          bestWinStreak = currentWinStreak;
        }
        updateProgress(state, "hot-streak", bestWinStreak, HOT_STREAK_TARGET, match.played_at);
      } else {
        if (currentWinStreak > bestWinStreak) {
          bestWinStreak = currentWinStreak;
        }
        currentWinStreak = 0;
      }

      // Revenge Smash
      const previousResult = lastResultByOpponent.get(opponentId);
      if (isWinner && previousResult === "loss") {
        revengeWins += 1;
        unlock(state, "revenge-smash", match.played_at, revengeWins);
      }
      lastResultByOpponent.set(opponentId, isWinner ? "win" : "loss");

      // Streak Breaker (check opponent streak before reset below)
      const opponentStreakBefore = winStreaksByPlayer.get(opponentId) ?? 0;
      if (isWinner && opponentStreakBefore >= STREAK_BREAKER_STREAK) {
        streakBreaks += 1;
        unlock(state, "streak-breaker", match.played_at, streakBreaks);
      }

      // Century Club & Match Maker progress stored for later use
    }

    // Update win streaks map for all players after evaluating conditions.
    const previousWinnerStreak = winStreaksByPlayer.get(winnerId) ?? 0;
    winStreaksByPlayer.set(winnerId, previousWinnerStreak + 1);
    winStreaksByPlayer.set(loserId, 0);
  }

  // Store cumulative progress for achievements driven by totals.
  const unlockedCountExcludingTrophy = Array.from(state.entries()).filter(
    ([id, value]) => id !== "trophy-hoarder" && value.unlocked,
  ).length;

  const trophyState = state.get("trophy-hoarder");
  if (trophyState) {
    trophyState.progressCurrent = unlockedCountExcludingTrophy;
    trophyState.progressTarget = TROPHY_HOARDER_TARGET;

    if (!trophyState.unlocked && unlockedCountExcludingTrophy >= TROPHY_HOARDER_TARGET) {
      trophyState.unlocked = true;
      const unlockOrder = ACHIEVEMENT_DEFINITIONS.filter((definition) => definition.id !== "trophy-hoarder")
        .map((definition) => state.get(definition.id))
        .filter((entry): entry is InternalAchievementState => Boolean(entry?.unlockedAt))
        .map((entry) => entry.unlockedAt!)
        .sort();
      trophyState.unlockedAt = unlockOrder.at(TROPHY_HOARDER_TARGET - 1) ?? unlockOrder.at(-1) ?? null;
    }
  }

  return ACHIEVEMENT_DEFINITIONS.map((definition) => {
    const entry = state.get(definition.id)!;
    const progressTarget = definition.target ?? entry.progressTarget;
    return {
      ...definition,
      unlocked: entry.unlocked,
      unlockedAt: entry.unlockedAt,
      progressCurrent: entry.progressCurrent,
      progressTarget,
    } satisfies PlayerAchievement;
  });
}

function unlock(
  state: Map<string, InternalAchievementState>,
  achievementId: string,
  playedAt: string,
  progressValue?: number,
): void {
  const current = state.get(achievementId);
  if (!current) {
    return;
  }
  if (!current.unlocked) {
    current.unlocked = true;
    current.unlockedAt = playedAt;
  }
  if (typeof progressValue === "number") {
    current.progressCurrent = progressValue;
  }
}

function updateProgress(
  state: Map<string, InternalAchievementState>,
  achievementId: string,
  amount: number,
  target: number,
  playedAt: string,
): void {
  const current = state.get(achievementId);
  if (!current) {
    return;
  }
  current.progressCurrent = amount;
  current.progressTarget = target;
  if (amount >= target) {
    unlock(state, achievementId, playedAt, amount);
  }
}

