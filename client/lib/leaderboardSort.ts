import type { LeaderboardRowData } from "./leaderboardRows";

export type SortKey = "name" | "played" | "wins" | "losses" | "winRate" | "eloDelta7d" | "rating";
export type SortDirection = "asc" | "desc";
export type LeaderboardSort = { key: SortKey; direction: SortDirection };

/** The Leaderboard's own order: by ELO, which is the rank. */
export const DEFAULT_SORT: LeaderboardSort = { key: "rating", direction: "desc" };

/** Pressing a column: the same one flips, a new one starts A to Z for names, highest first for numbers. */
export function nextSort(current: LeaderboardSort, key: SortKey): LeaderboardSort {
  if (current.key === key) return { key, direction: current.direction === "asc" ? "desc" : "asc" };
  return { key, direction: key === "name" ? "asc" : "desc" };
}

type Sortable = Pick<LeaderboardRowData, SortKey | "rank">;

/** Sorts a copy. Equal values keep their ranked order, whichever the direction. */
export function sortRows<T extends Sortable>(rows: readonly T[], sort: LeaderboardSort): T[] {
  const sign = sort.direction === "asc" ? 1 : -1;
  const ranked = rows.map((row, index) => ({ row, index }));
  return ranked
    .sort((a, b) => {
      const x = a.row[sort.key];
      const y = b.row[sort.key];
      const order = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
      return order !== 0 ? sign * order : a.index - b.index;
    })
    .map(({ row }) => row);
}
