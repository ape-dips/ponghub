export function getWinnerAndLoser(
  p1: number,
  p2: number,
): { winner: 1 | 2; loserScore: number } | null {
  if (p1 > p2) return { winner: 1, loserScore: p2 };
  if (p2 > p1) return { winner: 2, loserScore: p1 };
  return null;
}

export function computeScoresFromLoser(
  winner: 1 | 2,
  loserScore: number,
): [number, number] {
  const winnerScore = loserScore >= 10 ? loserScore + 2 : 11;
  return winner === 1 ? [winnerScore, loserScore] : [loserScore, winnerScore];
}

export function stepScore(
  key: "ArrowLeft" | "ArrowRight" | " ",
  p1: number,
  p2: number,
): [number, number] {
  const state = getWinnerAndLoser(p1, p2);
  if (!state) return [p1, p2];
  if (key === "ArrowLeft") {
    if (state.loserScore === 0) return [p1, p2];
    return computeScoresFromLoser(state.winner, state.loserScore - 1);
  }
  if (key === "ArrowRight") {
    return computeScoresFromLoser(state.winner, state.loserScore + 1);
  }
  return computeScoresFromLoser(state.winner === 1 ? 2 : 1, state.loserScore);
}

/**
 * A digit typed into a score box. A selected score (as it is when the box gets
 * focus) is replaced; otherwise a one-digit score takes the digit after it and
 * a two-digit score starts over. Never above 99.
 */
export function typeDigit(current: number, digit: number, replace: boolean): number {
  if (replace || current >= 10) return digit;
  return Math.min(current * 10 + digit, 99);
}
