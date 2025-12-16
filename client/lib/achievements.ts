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
    id: "monday-nullifier",
    name: "Nullemandag",
    description: "Vinn 11–0 på en mandag.",
  },
  {
    id: "tuesday-nullifier",
    name: "Nulletirsdag",
    description: "Vinn 11–0 på en tirsdag.",
  },
  {
    id: "wednesday-nullifier",
    name: "Nulleonsdag",
    description: "Vinn 11–0 på en onsdag.",
  },
  {
    id: "thursday-nullifier",
    name: "Nulletorsdag",
    description: "Vinn 11–0 på en torsdag.",
  },
  {
    id: "friday-nullifier",
    name: "Nullefredag",
    description: "Vinn 11–0 på en fredag.",
  },
  {
    id: "saturday-nullifier",
    name: "Nullelørdag",
    description: "Vinn 11–0 på en lørdag.",
  },
  {
    id: "sunday-nullifier",
    name: "Nullesøndag",
    description: "Vinn 11–0 på en søndag.",
  },
  {
    id: "ultimate-nuller",
    name: "Ukens Nuller",
    description: "Vinn 11–0 hver dag i uka.",
    target: 7,
  },
  {
    id: "edge-lord",
    name: "Edge Lord",
    description: "Vinn tre kamper på rad med seiersmargin på to poeng.",
    target: 3,
  },
  {
    id: "deuce-goose",
    name: "Deuce Goose",
    description: "Vinn tre deuce-kamper på rad (12–10 eller høyere).",
    target: 3,
  },
  {
    id: "hot-streak",
    name: "Streaker",
    description: "String together five wins in a row.",
    target: 5,
  },
  {
    id: "revenge-smash",
    name: "Revenge Smash",
    description: "Vinn mot en spiller som dominerer deg.",
  },
  {
    id: "century-club",
    name: "Bonnie Blue",
    description: "Tap 100 ganger.",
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

const EDGE_LORD_STREAK_TARGET = 3;
const DEUCE_GOOSE_STREAK_TARGET = 3;
const HOT_STREAK_TARGET = 5;
const MATCH_MAKER_TARGET = 10;
const CENTURY_CLUB_TARGET = 100;
const STREAK_BREAKER_STREAK = 5;
const TROPHY_HOARDER_TARGET = 5;

const DAILY_NULLER_ACHIEVEMENT_IDS: string[] = [
  "sunday-nullifier",
  "monday-nullifier",
  "tuesday-nullifier",
  "wednesday-nullifier",
  "thursday-nullifier",
  "friday-nullifier",
  "saturday-nullifier",
];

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

  const uniqueOpponents = new Set<number>();
  let consecutiveTwoPointWins = 0;
  let consecutiveDeuceWins = 0;
  let currentWinStreak = 0;
  let bestWinStreak = 0;
  let streakBreaks = 0;
  let totalLosses = 0;

  const dailyNullerDays = new Set<number>();
  const consecutiveLossesByOpponent = new Map<number, number>();
  const winStreaksByPlayer = new Map<number, number>();

  for (const match of sortedMatches) {
    const [playerOneId, playerTwoId] = match.players;
    const winnerId = match.winner;
    const loserId = playerOneId === winnerId ? playerTwoId : playerOneId;

    const trackedPlayerInMatch = playerId === playerOneId || playerId === playerTwoId;

    if (trackedPlayerInMatch) {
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

      if (!isWinner) {
        totalLosses += 1;
        updateProgress(state, "century-club", totalLosses, CENTURY_CLUB_TARGET, match.played_at);
      }

      const dayAchievementStateBefore = dailyNullerDays.size;
      if (isWinner && scoreAgainst === 0) {
        const playedAt = new Date(match.played_at);
        const dayIndex = playedAt.getDay();
        const achievementId = DAILY_NULLER_ACHIEVEMENT_IDS[dayIndex];
        dailyNullerDays.add(dayIndex);
        if (achievementId && dailyNullerDays.size !== dayAchievementStateBefore) {
          unlock(state, achievementId, match.played_at);
        }
        const ultimateState = state.get("ultimate-nuller");
        if (ultimateState) {
          ultimateState.progressCurrent = dailyNullerDays.size;
          ultimateState.progressTarget = 7;
          if (!ultimateState.unlocked && dailyNullerDays.size >= 7) {
            ultimateState.unlocked = true;
            ultimateState.unlockedAt = match.played_at;
          }
        }
      } else {
        const ultimateState = state.get("ultimate-nuller");
        if (ultimateState) {
          ultimateState.progressCurrent = dailyNullerDays.size;
          ultimateState.progressTarget = 7;
        }
      }

      // Edge Lord
      if (isWinner && margin === 2) {
        consecutiveTwoPointWins += 1;
      } else {
        consecutiveTwoPointWins = 0;
      }
      updateProgress(
        state,
        "edge-lord",
        consecutiveTwoPointWins,
        EDGE_LORD_STREAK_TARGET,
        match.played_at,
      );

      // Deuce Goose
      if (isWinner && scoreFor >= 12 && scoreAgainst >= 10) {
        consecutiveDeuceWins += 1;
      } else {
        consecutiveDeuceWins = 0;
      }
      updateProgress(
        state,
        "deuce-goose",
        consecutiveDeuceWins,
        DEUCE_GOOSE_STREAK_TARGET,
        match.played_at,
      );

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
      const previousLossStreak = consecutiveLossesByOpponent.get(opponentId) ?? 0;
      if (isWinner) {
        if (previousLossStreak >= 3) {
          unlock(state, "revenge-smash", match.played_at, previousLossStreak);
        }
        consecutiveLossesByOpponent.set(opponentId, 0);
        const revengeState = state.get("revenge-smash");
        if (revengeState) {
          revengeState.progressCurrent = 0;
          revengeState.progressTarget = 3;
        }
      } else {
        const updatedLossStreak = previousLossStreak + 1;
        consecutiveLossesByOpponent.set(opponentId, updatedLossStreak);
        const revengeState = state.get("revenge-smash");
        if (revengeState) {
          revengeState.progressCurrent = updatedLossStreak;
          revengeState.progressTarget = 3;
        }
      }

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

