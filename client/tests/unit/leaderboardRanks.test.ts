import { describe, expect, it } from "vitest";
import { rankByRating } from "@/lib/leaderboardRanks";

const entry = (id: number, name: string, rating: number) => ({ id, name, rating });

describe("rankByRating", () => {
  it("orders by ELO, highest first, and numbers the ranks from 1", () => {
    const ranked = rankByRating([entry(1, "Ada", 400), entry(2, "Bo", 512), entry(3, "Cy", 455)]);
    expect(ranked.map((r) => [r.name, r.rank])).toEqual([
      ["Bo", 1],
      ["Cy", 2],
      ["Ada", 3],
    ]);
  });

  it("gives players who show the same ELO the same rank and skips the next one", () => {
    const ranked = rankByRating([
      entry(1, "Ada", 800),
      entry(2, "Bo", 764.4),
      entry(3, "Cy", 763.6),
      entry(4, "Di", 700),
    ]);
    expect(ranked.map((r) => [r.name, r.rank])).toEqual([
      ["Ada", 1],
      ["Bo", 2],
      ["Cy", 2],
      ["Di", 4],
    ]);
  });

  it("breaks an exact tie by name, and both keep the rank", () => {
    const ranked = rankByRating([entry(1, "Ola", 500), entry(2, "Kari", 500)]);
    expect(ranked.map((r) => [r.name, r.rank])).toEqual([
      ["Kari", 1],
      ["Ola", 1],
    ]);
  });

  it("returns an empty list for no players", () => {
    expect(rankByRating([])).toEqual([]);
  });
});
