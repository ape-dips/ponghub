import { describe, expect, it } from "vitest";
import {
  buildHeadToHead,
  buildPlayerMatchups,
  buildPlayerStats,
  deriveStatsSnapshot,
} from "@/lib/playerStats";
import type { Match, Player } from "@/lib/types";

const alice: Player = { id: 1, name: "Alice", seasons: {} };
const bob: Player = { id: 2, name: "Bob", seasons: {} };
const carol: Player = { id: 3, name: "Carol", seasons: {} };
const players = [alice, bob, carol];

const matches: Match[] = [
  { id: 1, recordedAt: "2024-01-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 5] },
  { id: 2, recordedAt: "2024-01-02T00:00:00.000Z", playerIds: [1, 2], winnerId: 2, scores: [5, 11] },
  { id: 3, recordedAt: "2024-01-03T00:00:00.000Z", playerIds: [1, 3], winnerId: 1, scores: [11, 8] },
];

describe("buildPlayerMatchups", () => {
  it("tracks wins and losses per opponent", () => {
    const matchups = buildPlayerMatchups(1, matches);
    expect(matchups["2"]).toEqual({ wins: 1, losses: 1, lastPlayedAt: "2024-01-02T00:00:00.000Z", lastMatchId: 2 });
    expect(matchups["3"]).toEqual({ wins: 1, losses: 0, lastPlayedAt: "2024-01-03T00:00:00.000Z", lastMatchId: 3 });
  });

  it("returns empty object when player has no matches", () => {
    expect(buildPlayerMatchups(99, matches)).toEqual({});
  });

  it("tracks latest match date per opponent", () => {
    const extraMatches: Match[] = [
      { id: 10, recordedAt: "2024-06-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 1, scores: [11, 0] },
      { id: 11, recordedAt: "2024-03-01T00:00:00.000Z", playerIds: [1, 2], winnerId: 2, scores: [0, 11] },
    ];
    const matchups = buildPlayerMatchups(1, extraMatches);
    expect(matchups["2"]?.lastPlayedAt).toBe("2024-06-01T00:00:00.000Z");
    expect(matchups["2"]?.lastMatchId).toBe(10);
  });
});

describe("buildPlayerStats", () => {
  it("computes correct win/loss counts", () => {
    const stats = buildPlayerStats(1, matches, players);
    expect(stats.wins).toBe(2);
    expect(stats.losses).toBe(1);
  });

  it("sets lastGame to the most recent match", () => {
    const stats = buildPlayerStats(1, matches, players);
    expect(stats.lastGame).not.toBeNull();
    expect(stats.lastGame?.matchId).toBe(3);
    expect(stats.lastGame?.didWin).toBe(true);
    expect(stats.lastGame?.opponent?.name).toBe("Carol");
    expect(stats.lastGame?.playerScore).toBe(11);
    expect(stats.lastGame?.opponentScore).toBe(8);
  });

  it("sets lastGame to null when player has no matches", () => {
    const stats = buildPlayerStats(99, matches, players);
    expect(stats.wins).toBe(0);
    expect(stats.losses).toBe(0);
    expect(stats.lastGame).toBeNull();
  });

  it("sets opponent to null when opponent is not in players list", () => {
    const unknownOpponentMatch: Match[] = [
      { id: 99, recordedAt: "2024-01-01T00:00:00.000Z", playerIds: [1, 99], winnerId: 1, scores: [11, 0] },
    ];
    const stats = buildPlayerStats(1, unknownOpponentMatch, players);
    expect(stats.lastGame?.opponent).toBeNull();
  });
});

describe("buildHeadToHead", () => {
  const getPlayerName = (id: number) => players.find((p) => p.id === id)?.name;

  it("computes correct win counts and win rates", () => {
    const result = buildHeadToHead(1, 2, matches, getPlayerName);
    expect(result.totalMatches).toBe(2);
    expect(result.playerOneWins).toBe(1);
    expect(result.playerTwoWins).toBe(1);
    expect(result.playerOneWinRate).toBe(0.5);
    expect(result.playerTwoWinRate).toBe(0.5);
  });

  it("returns zero win rates when no matches have been played", () => {
    const result = buildHeadToHead(1, 2, [], getPlayerName);
    expect(result.totalMatches).toBe(0);
    expect(result.playerOneWinRate).toBe(0);
    expect(result.playerTwoWinRate).toBe(0);
    expect(result.lastGame).toBeNull();
  });

  it("win rates sum to 1 when there are matches", () => {
    const result = buildHeadToHead(1, 2, matches, getPlayerName);
    expect(result.playerOneWinRate + result.playerTwoWinRate).toBeCloseTo(1);
  });

  it("identifies the most recent match as lastGame", () => {
    const result = buildHeadToHead(1, 2, matches, getPlayerName);
    expect(result.lastGame?.matchId).toBe(2);
    expect(result.lastGame?.winnerId).toBe(2);
    expect(result.lastGame?.winnerName).toBe("Bob");
    expect(result.lastGame?.scores).toEqual([5, 11]);
  });

  it("uses 'Unknown' for winner name when player not found", () => {
    const result = buildHeadToHead(1, 2, matches, () => undefined);
    expect(result.lastGame?.winnerName).toBe("Unknown");
  });

  it("only counts matches between the two specified players", () => {
    const result = buildHeadToHead(1, 3, matches, getPlayerName);
    expect(result.totalMatches).toBe(1);
    expect(result.playerOneWins).toBe(1);
    expect(result.playerTwoWins).toBe(0);
  });
});

describe("deriveStatsSnapshot", () => {
  it("aggregates wins, losses, and matchup records", () => {
    const snapshot = deriveStatsSnapshot(1, matches, players);
    expect(snapshot.matchesPlayed).toBe(3);
    expect(snapshot.wins).toBe(2);
    expect(snapshot.losses).toBe(1);
    expect(Object.keys(snapshot.matchups)).toHaveLength(2);
    expect(snapshot.matchups["2"]?.wins).toBe(1);
    expect(snapshot.matchups["3"]?.wins).toBe(1);
  });

  it("returns zeroes for a player with no matches", () => {
    const snapshot = deriveStatsSnapshot(99, matches, players);
    expect(snapshot.matchesPlayed).toBe(0);
    expect(snapshot.wins).toBe(0);
    expect(snapshot.losses).toBe(0);
    expect(Object.keys(snapshot.matchups)).toHaveLength(0);
  });
});
