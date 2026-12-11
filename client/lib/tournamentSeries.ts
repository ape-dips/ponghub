// Decides a best-of series from its game scores, so the server can check the
// winner it's sent (#137) and record only the games that counted.
import { validateScores } from "@/features/matches/domain/matchRules";
import type { Tournament, TournamentFormat, TournamentMatch } from "@/lib/types";

export type SeriesResult = { winner: "one" | "two"; games: [number, number][] } | { error: string };

export const TOURNAMENT_FORMATS: TournamentFormat[] = ["bo1", "bo3", "bo5", "bo7"];

export const isTournamentFormat = (value: unknown): value is TournamentFormat =>
  TOURNAMENT_FORMATS.includes(value as TournamentFormat);

/** 1, 3, 5 or 7. */
export const bestOf = (format: TournamentFormat): number => Number(format.slice(2));

/** "Best of 3". */
export const formatLabel = (format: TournamentFormat) => `Best of ${bestOf(format)}`;

/** The final: the knockout match in the last round that isn't for third place. Third place plays at the knockout's length. */
export function isFinal(tournament: Tournament, match: TournamentMatch): boolean {
  if (match.stage === "group" || match.thirdPlace) return false;
  const last = Math.max(...tournament.matches.filter((m) => m.stage !== "group").map((m) => m.round));
  return match.round === last;
}

/** The length `match` must be played at, or undefined when the tournament leaves it open. */
export function requiredFormat(tournament: Tournament, match: TournamentMatch): TournamentFormat | undefined {
  const formats = tournament.formats;
  if (!formats) return undefined;
  if (match.stage === "group") return formats.group;
  return isFinal(tournament, match) ? formats.final : formats.knockout;
}

/**
 * Plays the games (player one's score first) in order until a player has won
 * the series. Games after that are dropped. Every counted game must be a valid
 * table tennis game: to 11, won by two.
 */
export function decideSeries(scores: [number, number][], format: TournamentFormat): SeriesResult {
  const winsNeeded = Math.ceil(bestOf(format) / 2);
  const games: [number, number][] = [];
  let one = 0;
  let two = 0;
  for (const [n, [a, b]] of scores.entries()) {
    if (a === b) return { error: `Game ${n + 1} is tied.` };
    const invalid = validateScores(Math.max(a, b), Math.min(a, b));
    if (invalid) return { error: `Game ${n + 1}: ${invalid}` };
    games.push([a, b]);
    if (a > b) one++;
    else two++;
    if (one === winsNeeded) return { winner: "one", games };
    if (two === winsNeeded) return { winner: "two", games };
  }
  const wins = winsNeeded === 1 ? "1 game win" : `${winsNeeded} game wins`;
  return { error: `The series isn't decided: a player needs ${wins}.` };
}
