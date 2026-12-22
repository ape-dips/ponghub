import { localDayNumber } from "@/lib/dates";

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

/**
 * How long before `now` a match was recorded: "5 min ago", "yesterday". `now` is
 * passed in (the server's time) so server and browser read the same; days are
 * calendar days in the league's time zone, so 23:30 yesterday is "yesterday"
 * just after midnight, not "x h ago".
 */
export const formatRelativeTime = (iso: string, now: number): string => {
  const then = new Date(iso).getTime();
  const diffMinutes = Math.floor(Math.floor((now - then) / 1000) / 60);
  const diffHours = Math.floor(diffMinutes / 60);

  if (diffMinutes < 1) return "just now";
  if (diffMinutes < 60) return `${diffMinutes} min ago`;
  if (diffHours < 24) return `${diffHours} h ago`;
  const diffDays = Math.max(localDayNumber(new Date(now)) - localDayNumber(new Date(then)), 1);
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 14) return "1 week ago";
  return `${Math.floor(diffDays / 7)} weeks ago`;
};
