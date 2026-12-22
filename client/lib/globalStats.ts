import { calculateEloRatings } from "@/lib/elo";
import type { Match, MmrConfig, Player } from "@/lib/types";

export type GlobalStats = {
  highestEloEver: { playerId: number; playerName: string; elo: number; achievedAt: string } | null;
  biggestSingleGain: { playerId: number; playerName: string; gain: number; opponentId: number; opponentName: string } | null;
  mostLopsidedWin: { winnerId: number; winnerName: string; loserId: number; loserName: string; score: string } | null;
  longestWinStreak: { playerId: number; playerName: string; count: number } | null;
  mostPlayedMatchup: { playerOneId: number; playerOneName: string; playerTwoId: number; playerTwoName: string; count: number } | null;
  mostActivePlayer: { playerId: number; playerName: string; matchCount: number } | null;
  mostUpsets: { playerId: number; playerName: string; upsetCount: number } | null;
};

export function computeGlobalStats(
  players: Player[],
  matches: Match[],
  mmrConfig?: MmrConfig,
): GlobalStats {
  const nullResult: GlobalStats = {
    highestEloEver: null,
    biggestSingleGain: null,
    mostLopsidedWin: null,
    longestWinStreak: null,
    mostPlayedMatchup: null,
    mostActivePlayer: null,
    mostUpsets: null,
  };

  if (matches.length === 0) {
    return nullResult;
  }

  const playerIndex = new Map(players.map((p) => [p.id, p]));

  const sortedMatches = [...matches].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );

  const { snapshots } = calculateEloRatings(players, sortedMatches, mmrConfig, true);

  const matchIndex = new Map(sortedMatches.map((m) => [m.id, m]));

  const initialRatings = calculateEloRatings(players, [], mmrConfig);
  const preMatchRatings = new Map<number, number>(initialRatings);

  // --- highestEloEver, biggestSingleGain, mostUpsets (single pass over snapshots) ---
  let highestEloEver: GlobalStats["highestEloEver"] = null;
  let biggestSingleGain: GlobalStats["biggestSingleGain"] = null;
  const upsetCounts = new Map<number, number>();

  for (const snapshot of snapshots) {
    const match = matchIndex.get(snapshot.matchId);
    if (!match) continue;

    const achievedAt = match.recordedAt;

    // highestEloEver
    if (snapshot.playerOneRating > (highestEloEver?.elo ?? -Infinity)) {
      const playerName = playerIndex.get(snapshot.playerOneId)?.name;
      if (playerName) {
        highestEloEver = { playerId: snapshot.playerOneId, playerName, elo: snapshot.playerOneRating, achievedAt };
      }
    }
    if (snapshot.playerTwoRating > (highestEloEver?.elo ?? -Infinity)) {
      const playerName = playerIndex.get(snapshot.playerTwoId)?.name;
      if (playerName) {
        highestEloEver = { playerId: snapshot.playerTwoId, playerName, elo: snapshot.playerTwoRating, achievedAt };
      }
    }

    // biggestSingleGain
    const preOne = preMatchRatings.get(snapshot.playerOneId) ?? 0;
    const preTwo = preMatchRatings.get(snapshot.playerTwoId) ?? 0;
    const gainOne = snapshot.playerOneRating - preOne;
    const gainTwo = snapshot.playerTwoRating - preTwo;

    if (gainOne > (biggestSingleGain?.gain ?? -Infinity)) {
      const playerName = playerIndex.get(snapshot.playerOneId)?.name;
      const opponentName = playerIndex.get(snapshot.playerTwoId)?.name;
      if (playerName && opponentName) {
        biggestSingleGain = {
          playerId: snapshot.playerOneId,
          playerName,
          gain: gainOne,
          opponentId: snapshot.playerTwoId,
          opponentName,
        };
      }
    }
    if (gainTwo > (biggestSingleGain?.gain ?? -Infinity)) {
      const playerName = playerIndex.get(snapshot.playerTwoId)?.name;
      const opponentName = playerIndex.get(snapshot.playerOneId)?.name;
      if (playerName && opponentName) {
        biggestSingleGain = {
          playerId: snapshot.playerTwoId,
          playerName,
          gain: gainTwo,
          opponentId: snapshot.playerOneId,
          opponentName,
        };
      }
    }

    // mostUpsets: winner had lower pre-match ELO than loser
    const winnerId = match.winnerId;
    const loserId = match.playerIds.find((id) => id !== winnerId);
    if (loserId !== undefined) {
      const winnerPre = preMatchRatings.get(winnerId) ?? 0;
      const loserPre = preMatchRatings.get(loserId) ?? 0;
      if (winnerPre < loserPre) {
        upsetCounts.set(winnerId, (upsetCounts.get(winnerId) ?? 0) + 1);
      }
    }

    preMatchRatings.set(snapshot.playerOneId, snapshot.playerOneRating);
    preMatchRatings.set(snapshot.playerTwoId, snapshot.playerTwoRating);
  }

  // --- mostLopsidedWin ---
  let mostLopsidedWin: GlobalStats["mostLopsidedWin"] = null;
  let maxScoreDiff = -1;
  for (const match of sortedMatches) {
    const diff = Math.abs(match.scores[0] - match.scores[1]);
    if (diff > maxScoreDiff) {
      maxScoreDiff = diff;
      const winner = playerIndex.get(match.winnerId);
      const loserId = match.playerIds.find((id) => id !== match.winnerId);
      const loser = loserId !== undefined ? playerIndex.get(loserId) : undefined;
      if (winner && loser) {
        const isWinnerFirst = match.playerIds[0] === match.winnerId;
        const winnerScore = isWinnerFirst ? match.scores[0] : match.scores[1];
        const loserScore = isWinnerFirst ? match.scores[1] : match.scores[0];
        mostLopsidedWin = {
          winnerId: winner.id,
          winnerName: winner.name,
          loserId: loser.id,
          loserName: loser.name,
          score: `${winnerScore}–${loserScore}`,
        };
      }
    }
  }

  // --- longestWinStreak ---
  const streakCounts = new Map<number, number>();
  const bestStreaks = new Map<number, number>();
  for (const match of sortedMatches) {
    const [p1, p2] = match.playerIds;
    const winnerId = match.winnerId;
    const loserId = winnerId === p1 ? p2 : p1;

    const currentWin = (streakCounts.get(winnerId) ?? 0) + 1;
    streakCounts.set(winnerId, currentWin);
    if (currentWin > (bestStreaks.get(winnerId) ?? 0)) {
      bestStreaks.set(winnerId, currentWin);
    }

    streakCounts.set(loserId, 0);
  }

  let longestWinStreak: GlobalStats["longestWinStreak"] = null;
  for (const [playerId, count] of bestStreaks) {
    if (count > (longestWinStreak?.count ?? 0)) {
      const playerName = playerIndex.get(playerId)?.name;
      if (playerName) {
        longestWinStreak = { playerId, playerName, count };
      }
    }
  }

  // --- mostPlayedMatchup ---
  const matchupCounts = new Map<string, NonNullable<GlobalStats["mostPlayedMatchup"]>>();
  for (const match of sortedMatches) {
    const [p1, p2] = match.playerIds;
    const minId = Math.min(p1, p2);
    const maxId = Math.max(p1, p2);
    const key = `${minId}-${maxId}`;
    const existing = matchupCounts.get(key);
    if (existing) {
      matchupCounts.set(key, { ...existing, count: existing.count + 1 });
    } else {
      const playerOneName = playerIndex.get(minId)?.name ?? "Unknown";
      const playerTwoName = playerIndex.get(maxId)?.name ?? "Unknown";
      matchupCounts.set(key, { playerOneId: minId, playerOneName, playerTwoId: maxId, playerTwoName, count: 1 });
    }
  }

  let mostPlayedMatchup: GlobalStats["mostPlayedMatchup"] = null;
  for (const data of matchupCounts.values()) {
    if (data.count > (mostPlayedMatchup?.count ?? 0)) {
      mostPlayedMatchup = data;
    }
  }

  // --- mostActivePlayer ---
  const matchCounts = new Map<number, number>();
  for (const match of sortedMatches) {
    for (const playerId of match.playerIds) {
      matchCounts.set(playerId, (matchCounts.get(playerId) ?? 0) + 1);
    }
  }

  let mostActivePlayer: GlobalStats["mostActivePlayer"] = null;
  for (const [playerId, matchCount] of matchCounts) {
    if (matchCount > (mostActivePlayer?.matchCount ?? 0)) {
      const playerName = playerIndex.get(playerId)?.name;
      if (playerName) {
        mostActivePlayer = { playerId, playerName, matchCount };
      }
    }
  }

  // --- mostUpsets (finalize) ---
  let mostUpsets: GlobalStats["mostUpsets"] = null;
  for (const [playerId, upsetCount] of upsetCounts) {
    if (upsetCount > (mostUpsets?.upsetCount ?? 0)) {
      const playerName = playerIndex.get(playerId)?.name;
      if (playerName) {
        mostUpsets = { playerId, playerName, upsetCount };
      }
    }
  }

  return {
    highestEloEver,
    biggestSingleGain,
    mostLopsidedWin,
    longestWinStreak,
    mostPlayedMatchup,
    mostActivePlayer,
    mostUpsets,
  };
}
