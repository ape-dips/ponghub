import { describe, expect, it } from "vitest";
import { computePlayerInsights } from "@/lib/playerStats";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import type { Match, Player } from "@/lib/types";

const makePlayer = (id: number, name: string): Player => ({ id, name, seasons: {} });
const makeMatch = (id: number, playerIds: [number, number], winnerId: number, scores: [number, number], recordedAt: string): Match => ({
  id,
  playerIds,
  winnerId,
  scores,
  recordedAt,
});

describe("buildEloTimeline (via computePlayerInsights)", () => {
  const players = [makePlayer(1, "Ada"), makePlayer(2, "Babbage"), makePlayer(3, "Turing")];

  it("returns empty eloHistory when player has no matches", () => {
    const matches: Match[] = [];
    const insights = computePlayerInsights(1, players, matches);
    expect(insights?.eloHistory).toEqual([]);
  });

  it("first point is an initial marker before any match", () => {
    const matches = [
      makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T10:00:00.000Z"),
    ];

    const insights = computePlayerInsights(1, players, matches);
    const history = insights!.eloHistory;

    expect(history[0].result).toBe("initial");
    expect(history[0].matchId).toBe(-1);
    expect(history[0].rating).toBe(INITIAL_RATING);
    expect(history[0].opponentId).toBeNull();
  });

  it("timeline ratings match calculateEloRatings snapshots", () => {
    const matches = [
      makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T10:00:00.000Z"),
      makeMatch(2, [1, 2], 2, [9, 11], "2024-01-02T10:00:00.000Z"),
      makeMatch(3, [1, 2], 1, [11, 5], "2024-01-03T10:00:00.000Z"),
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);
    const insights = computePlayerInsights(1, players, matches);
    const history = insights!.eloHistory;

    // history[0] is the "initial" sentinel, so match points start at index 1
    const matchPoints = history.slice(1);
    const p1Snapshots = snapshots.filter((s) => s.playerOneId === 1 || s.playerTwoId === 1);

    expect(matchPoints).toHaveLength(p1Snapshots.length);

    matchPoints.forEach((point, i) => {
      const snapshot = p1Snapshots[i];
      const expected = snapshot.playerOneId === 1 ? snapshot.playerOneRating : snapshot.playerTwoRating;
      expect(point.rating).toBeCloseTo(expected);
    });
  });

  it("records correct opponent and result per timeline point", () => {
    const matches = [
      makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T10:00:00.000Z"),
      makeMatch(2, [1, 2], 2, [9, 11], "2024-01-02T10:00:00.000Z"),
    ];

    const insights = computePlayerInsights(1, players, matches);
    const history = insights!.eloHistory;

    const [, win, loss] = history;
    expect(win.result).toBe("win");
    expect(win.opponentId).toBe(2);
    expect(win.opponentName).toBe("Babbage");

    expect(loss.result).toBe("loss");
    expect(loss.opponentId).toBe(2);
  });

  it("only includes matches involving the tracked player", () => {
    const matches = [
      makeMatch(1, [1, 2], 1, [11, 7], "2024-01-01T10:00:00.000Z"),
      makeMatch(2, [2, 3], 2, [11, 5], "2024-01-02T10:00:00.000Z"), // player 1 not involved
      makeMatch(3, [1, 3], 3, [9, 11], "2024-01-03T10:00:00.000Z"),
    ];

    const insights = computePlayerInsights(1, players, matches);
    const matchPoints = insights!.eloHistory.slice(1); // skip initial

    // player 1 is in match 1 and 3, not match 2
    expect(matchPoints).toHaveLength(2);
    expect(matchPoints[0].matchId).toBe(1);
    expect(matchPoints[1].matchId).toBe(3);
  });

  it("rating after match against a third party is correctly affected by that match", () => {
    // Match between players 2 and 3 changes their ratings, which affects player 1's
    // subsequent rating calculations. Timeline should reflect this via calculateEloRatings.
    const matches = [
      makeMatch(1, [2, 3], 2, [11, 5], "2024-01-01T10:00:00.000Z"), // p1 not involved
      makeMatch(2, [1, 2], 1, [11, 7], "2024-01-02T10:00:00.000Z"), // p1 wins vs boosted p2
    ];

    const { snapshots } = calculateEloRatings(players, matches, undefined, true);
    const insights = computePlayerInsights(1, players, matches);
    const matchPoints = insights!.eloHistory.slice(1);

    // player 1's rating after match 2 should match snapshot for match id 2
    const snap = snapshots.find((s) => s.matchId === 2)!;
    const expected = snap.playerOneId === 1 ? snap.playerOneRating : snap.playerTwoRating;
    expect(matchPoints[0].rating).toBeCloseTo(expected);
  });

  it("score field is oriented from the tracked player's perspective", () => {
    const matches = [
      makeMatch(1, [2, 1], 1, [7, 11], "2024-01-01T10:00:00.000Z"), // player 1 is playerTwo
    ];

    const insights = computePlayerInsights(1, players, matches);
    const point = insights!.eloHistory[1];

    // scores[0] = 7 (player 2's score), scores[1] = 11 (player 1's score)
    // from player 1's perspective: scoreFor=11, scoreAgainst=7
    expect(point.score).toEqual([11, 7]);
  });
});
