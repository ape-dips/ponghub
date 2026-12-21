import { formatSeasonCountdown } from "./formatters";
import type { Season } from "./types";

/** The line above the Leaderboard: time left, or who won once the season is over. */
export type SeasonStatus =
  | { kind: "countdown"; seasonNumber: number; text: string }
  | { kind: "complete"; seasonNumber: number; winnerName: string | null };

/**
 * `leader` is the top of the Leaderboard. It names the winner of a finished
 * season until the cutover stores `seasonWinnerId` (docs/season-cutover.md).
 */
export function seasonStatus(
  season: Season | null,
  leader: { id: number; name: string } | null,
  playerNames: Record<number, string>,
): SeasonStatus | null {
  const countdown = formatSeasonCountdown(season?.endDate ?? null);
  if (!season || !countdown) return null;
  const ended = new Date(season.endDate ?? "").getTime() <= Date.now();
  if (!ended) return { kind: "countdown", seasonNumber: season.id, text: countdown };
  const stored = season.seasonWinnerId != null ? playerNames[season.seasonWinnerId] : undefined;
  return { kind: "complete", seasonNumber: season.id, winnerName: stored ?? leader?.name ?? null };
}
