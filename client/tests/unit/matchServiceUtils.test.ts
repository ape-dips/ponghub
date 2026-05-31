import { describe, expect, it } from "vitest";
import { validateMatchPayload } from "@/features/matches/application/matchPayload";

const getPlayer = (id: number) => (id === 1 || id === 2 ? { id } : undefined);

describe("match service utils", () => {
  it("accepts valid payloads", () => {
    const payload = {
      playerOneId: 1,
      playerTwoId: 2,
      winnerId: 1,
      scores: [11, 7],
    };

    const parsed = validateMatchPayload(payload, getPlayer);
    expect(parsed.scores).toEqual([11, 7]);
    expect(parsed.winnerLookup).toBe(1);
  });

  it("rejects missing players", () => {
    const payload = {
      playerOneId: 1,
      playerTwoId: 3,
      winnerId: 1,
      scores: [11, 7],
    };

    expect(() => validateMatchPayload(payload, getPlayer)).toThrow(/players were not found/i);
  });
});
