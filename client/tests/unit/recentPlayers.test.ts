import { describe, expect, it } from "vitest";
import { recentOpponents, recentPlayers } from "@/lib/recentPlayers";
import { makeMatch } from "../fixtures/builders";

const at = (id: number, playerIds: [number, number], recordedAt: string) =>
  makeMatch({ id, playerIds, winnerId: playerIds[0], recordedAt });

// Stored out of order on purpose: recency comes from recordedAt, not list order.
const matches = [
  at(1, [1, 2], "2026-11-01T10:00:00Z"),
  at(3, [3, 1], "2026-11-03T10:00:00Z"),
  at(2, [4, 5], "2026-11-02T10:00:00Z"),
  at(4, [1, 2], "2026-11-04T10:00:00Z"),
  at(5, [6, 7], "2026-11-05T10:00:00Z"),
];

describe("recentPlayers", () => {
  it("lists players by their latest match, newest first, each once", () => {
    expect(recentPlayers(matches)).toEqual([6, 7, 1, 2, 3]);
  });

  it("stops at the limit", () => {
    expect(recentPlayers(matches, 3)).toEqual([6, 7, 1]);
  });

  it("is empty without matches", () => {
    expect(recentPlayers([])).toEqual([]);
  });
});

describe("recentOpponents", () => {
  it("lists a player's opponents by their latest meeting, newest first, each once", () => {
    expect(recentOpponents(matches, 1)).toEqual([2, 3]);
  });

  it("is empty for a player without matches", () => {
    expect(recentOpponents(matches, 99)).toEqual([]);
  });

  it("stops at the limit", () => {
    expect(recentOpponents(matches, 1, 1)).toEqual([2]);
  });
});
