/**
 * Leaderboard order and ranks, shared by the table and the "Last 7 days" recap
 * so a rank means the same thing in both places.
 */

export type Rankable = { id: number; name: string; rating: number };

/** The ELO the Leaderboard shows: a whole number. */
export const displayRating = (rating: number): number => Math.round(rating);

/** Leaderboard order: highest ELO first, then by name. */
export const compareByRating = (a: Rankable, b: Rankable): number =>
  b.rating !== a.rating ? b.rating - a.rating : a.name.localeCompare(b.name);

/**
 * Sorts by `compareByRating` and gives each entry its rank. Players who show
 * the same ELO share a rank and the next rank is skipped ("1, 2, 2, 4"), so
 * two rows reading 764 never sit at #55 and #56.
 */
export function rankByRating<T extends Rankable>(entries: readonly T[]): Array<T & { rank: number }> {
  const sorted = [...entries].sort(compareByRating);
  let previous: { shown: number; rank: number } | null = null;
  return sorted.map((entry, index) => {
    const shown = displayRating(entry.rating);
    const rank = previous && previous.shown === shown ? previous.rank : index + 1;
    previous = { shown, rank };
    return { ...entry, rank };
  });
}
