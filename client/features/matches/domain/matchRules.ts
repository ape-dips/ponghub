export const validateScores = (winnerScore: number, loserScore: number): string | null => {
  if (!Number.isInteger(winnerScore) || !Number.isInteger(loserScore)) {
    return "Scores must be whole numbers.";
  }

  if (winnerScore < 0 || loserScore < 0) {
    return "Scores cannot be negative.";
  }

  if (winnerScore <= loserScore) {
    return "Winner must have a higher score.";
  }

  if (winnerScore < 11) {
    return "Winning score must reach 11.";
  }

  if (Math.abs(winnerScore - loserScore) < 2) {
    return "Must win by two.";
  }

  return null;
};
