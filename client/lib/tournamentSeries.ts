// Decides a best-of series from its game scores, so the server can check the
// winner it's sent (#137) and record only the games that counted.
import { validateScores } from "@/features/matches/domain/matchRules";
import type { TournamentFormat } from "@/lib/types";

export type SeriesResult = { winner: "one" | "two"; games: [number, number][] } | { error: string };

export const bestOf = (format: TournamentFormat): number => (format === "bo5" ? 5 : format === "bo3" ? 3 : 1);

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
