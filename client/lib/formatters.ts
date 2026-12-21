export const formatSeasonCountdown = (endDate: string | null): string | null => {
  if (!endDate) {
    return null;
  }

  const endTime = new Date(endDate).getTime();
  if (!Number.isFinite(endTime)) {
    return null;
  }

  const now = Date.now();
  const remainingMs = endTime - now;
  if (remainingMs <= 0) {
    return "Season complete";
  }

  const totalMinutes = Math.floor(remainingMs / (60 * 1000));
  const totalHours = Math.floor(totalMinutes / 60);
  const totalDays = Math.floor(totalHours / 24);

  if (totalDays > 2) {
    return `${totalDays} days left`;
  }

  if (totalHours > 4) {
    return `${totalHours} hours left`;
  }

  const hours = Math.max(totalHours, 0);
  const minutes = Math.max(totalMinutes - hours * 60, 0);
  return `${hours} h ${minutes} min left`;
};

/**
 * A ratio (0–1) as a whole-number percentage: "75%". Rounding never turns a
 * record with a loss into "100%" or one with a win into "0%".
 */
export const formatPercent = (ratio: number): string => {
  if (!Number.isFinite(ratio) || ratio <= 0) return "0%";
  if (ratio >= 1) return "100%";
  const whole = Math.min(Math.max(Math.round(ratio * 100), 1), 99);
  return `${whole}%`;
};

/** A wins–losses record with an en dash, as typeset elsewhere ("12–5"). */
export const formatRecord = (wins: number, losses: number): string => `${wins}–${losses}`;
