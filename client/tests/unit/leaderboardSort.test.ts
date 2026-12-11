import { describe, expect, it } from "vitest";
import { DEFAULT_SORT, nextSort, sortRows } from "@/lib/leaderboardSort";

const rows = [
  { id: 1, name: "Bo", rank: 1, rating: 520, winRate: 0.5, eloDelta7d: -4, played: 8, wins: 4, losses: 4 },
  { id: 2, name: "Ada", rank: 2, rating: 480, winRate: 0.75, eloDelta7d: 20, played: 4, wins: 3, losses: 1 },
  { id: 3, name: "Cy", rank: 3, rating: 410, winRate: 0.5, eloDelta7d: 0, played: 2, wins: 1, losses: 1 },
];
const names = (sorted: typeof rows) => sorted.map((r) => r.name);

describe("leaderboard sorting", () => {
  it("defaults to ELO, highest first: the ranked order", () => {
    expect(DEFAULT_SORT).toEqual({ key: "rating", direction: "desc" });
    expect(names(sortRows(rows, DEFAULT_SORT))).toEqual(["Bo", "Ada", "Cy"]);
  });

  it("sorts numbers highest first and names A to Z on the first press", () => {
    expect(nextSort(DEFAULT_SORT, "winRate")).toEqual({ key: "winRate", direction: "desc" });
    expect(nextSort(DEFAULT_SORT, "name")).toEqual({ key: "name", direction: "asc" });
  });

  it("flips the direction when the same column is pressed again", () => {
    expect(nextSort({ key: "winRate", direction: "desc" }, "winRate")).toEqual({ key: "winRate", direction: "asc" });
    expect(nextSort(DEFAULT_SORT, "rating")).toEqual({ key: "rating", direction: "asc" });
  });

  it("keeps ranked order between equal values", () => {
    expect(names(sortRows(rows, { key: "winRate", direction: "desc" }))).toEqual(["Ada", "Bo", "Cy"]);
    expect(names(sortRows(rows, { key: "winRate", direction: "asc" }))).toEqual(["Bo", "Cy", "Ada"]);
  });

  it("sorts by name and by the 7-day change", () => {
    expect(names(sortRows(rows, { key: "name", direction: "asc" }))).toEqual(["Ada", "Bo", "Cy"]);
    expect(names(sortRows(rows, { key: "eloDelta7d", direction: "desc" }))).toEqual(["Ada", "Cy", "Bo"]);
  });
});
