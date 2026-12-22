import { describe, expect, it } from "vitest";
import { calculateEloRatings } from "@/lib/elo";
import { leagueLeaderboard } from "@/lib/leaderboardSeason";
import {
  LAST_MATCH_FADE_MS,
  LAST_MATCH_NOTE_MS,
  lastMatchDeltas,
  lastMatchNotePhase,
  pinnedBar,
  yourLastMatch,
} from "@/lib/leaderboardYou";
import { makeMatch, makePlayers, makeSeason } from "../fixtures/builders";

// Keeping "you" in view on the Leaderboard (#410): what your last match did and
// when your row is pinned as a bar.

const players = makePlayers("Ada", "Bo", "Cy");
const at = (minute: number) => `2026-12-22T12:${String(minute).padStart(2, "0")}:00.000Z`;
const matches = [
  makeMatch({ id: 1, playerIds: [1, 2], winnerId: 1, scores: [11, 9], recordedAt: at(0) }),
  makeMatch({ id: 2, playerIds: [3, 1], winnerId: 3, scores: [11, 9], recordedAt: at(5) }),
  makeMatch({ id: 3, playerIds: [2, 3], winnerId: 2, scores: [11, 5], recordedAt: at(9) }),
];

describe("lastMatchDeltas", () => {
  it("is each player's ELO change in their latest match, in whole numbers as the Leaderboard shows them", () => {
    const { snapshots } = calculateEloRatings(players, matches, undefined, true);
    const deltas = lastMatchDeltas(snapshots, 400);

    // Ada's latest is match 2: her rating after match 1 against after match 2.
    const beforeAda = calculateEloRatings(players, matches.slice(0, 1)).get(1)!;
    const afterAda = calculateEloRatings(players, matches.slice(0, 2)).get(1)!;
    expect(deltas.get(1)).toBe(Math.round(afterAda) - Math.round(beforeAda));
    expect(deltas.get(1)).toBeLessThan(0);

    const beforeBo = calculateEloRatings(players, matches.slice(0, 2)).get(2)!;
    const afterBo = calculateEloRatings(players, matches).get(2)!;
    expect(deltas.get(2)).toBe(Math.round(afterBo) - Math.round(beforeBo));
    expect(deltas.get(2)).toBeGreaterThan(0);
  });

  it("starts a player's first match from the initial rating: 400 against 400, a 2-point win is +32", () => {
    const { snapshots } = calculateEloRatings(players, matches.slice(0, 1), undefined, true);
    expect(lastMatchDeltas(snapshots, 400)).toEqual(new Map([[1, 32], [2, -32]]));
  });

  it("whole numbers the way the Leaderboard shows them: truncated where it shows the stored ELO", () => {
    const { snapshots } = calculateEloRatings(players, matches, undefined, true);
    const beforeBo = calculateEloRatings(players, matches.slice(0, 2)).get(2)!;
    const afterBo = calculateEloRatings(players, matches).get(2)!;
    expect(lastMatchDeltas(snapshots, 400, Math.trunc).get(2)).toBe(Math.trunc(afterBo) - Math.trunc(beforeBo));
    expect(Math.trunc(afterBo) - Math.trunc(beforeBo)).not.toBe(Math.round(afterBo) - Math.round(beforeBo));
  });

  it("is empty without matches", () => {
    expect(lastMatchDeltas([], 400)).toEqual(new Map());
  });
});

describe("leagueLeaderboard", () => {
  it("gives each row its player's last-match ELO change, on the same terms as the ELO it shows", () => {
    const { rows } = leagueLeaderboard({ players, matches, season: makeSeason(), tournaments: [], now: Date.parse(at(30)) });
    const { snapshots } = calculateEloRatings(players, matches, makeSeason().mmr, true);
    const deltas = lastMatchDeltas(snapshots, 400);
    expect(rows.map((row) => [row.id, row.lastMatchDelta])).toEqual(rows.map((row) => [row.id, deltas.get(row.id)]));
    expect(rows.find((row) => row.id === 1)?.lastPlayedAt).toBe(at(5));
  });

  it("truncates the change where the Leaderboard shows the stored ELO, which is truncated", () => {
    const final = calculateEloRatings(players, matches);
    const stored = players.map((player) => ({ ...player, seasons: { "1": { matchesPlayed: 2, wins: 1, losses: 1, winRate: 50, finalElo: Math.trunc(final.get(player.id)!) } },
    }));
    const { rows } = leagueLeaderboard({ players: stored, matches, season: makeSeason(), tournaments: [], now: Date.parse(at(30)) });
    const { snapshots } = calculateEloRatings(players, matches, makeSeason().mmr, true);
    const deltas = lastMatchDeltas(snapshots, 400, Math.trunc);
    // The data has to tell the two apart.
    expect(deltas).not.toEqual(lastMatchDeltas(snapshots, 400, Math.round));
    expect(rows.map((row) => [row.id, row.lastMatchDelta])).toEqual(rows.map((row) => [row.id, deltas.get(row.id)]));
  });
});

describe("yourLastMatch", () => {
  const rows = [
    { id: 1, rank: 1, rating: 1100, lastPlayedAt: at(3), lastMatchDelta: 12, league: { id: "a", name: "A" } },
    { id: 4, rank: 2, rating: 1050, lastPlayedAt: at(8), lastMatchDelta: -9, league: { id: "b", name: "B" } },
    { id: 7, rank: 3, rating: 990, lastPlayedAt: null, league: { id: "a", name: "A" } },
  ];

  it("is the newest of your rows' last matches, with that row's rank", () => {
    expect(yourLastMatch(rows, new Set(["a/1", "b/4"]))).toEqual({ delta: -9, rank: 2, at: Date.parse(at(8)) });
    expect(yourLastMatch(rows, new Set(["a/1"]))).toEqual({ delta: 12, rank: 1, at: Date.parse(at(3)) });
  });

  it("is nothing without a row of yours, or when it has no match or no change worked out", () => {
    expect(yourLastMatch(rows, new Set())).toBeNull();
    expect(yourLastMatch(rows, new Set(["a/7"]))).toBeNull();
    expect(yourLastMatch([{ ...rows[0], lastMatchDelta: undefined }], new Set(["a/1"]))).toBeNull();
  });
});

describe("lastMatchNotePhase", () => {
  const recorded = Date.parse(at(0));

  it("shows the note while the match is new, fades it in its last second and then drops it", () => {
    expect(lastMatchNotePhase(recorded, recorded)).toBe("shown");
    expect(lastMatchNotePhase(recorded, recorded + LAST_MATCH_NOTE_MS - LAST_MATCH_FADE_MS - 1)).toBe("shown");
    expect(lastMatchNotePhase(recorded, recorded + LAST_MATCH_NOTE_MS - LAST_MATCH_FADE_MS)).toBe("fading");
    expect(lastMatchNotePhase(recorded, recorded + LAST_MATCH_NOTE_MS)).toBe("gone");
  });

  it("lasts 10 minutes", () => {
    expect(LAST_MATCH_NOTE_MS).toBe(10 * 60_000);
  });

  it("shows a match a little ahead of this device's clock, and drops one far ahead", () => {
    expect(lastMatchNotePhase(recorded + 5_000, recorded)).toBe("shown");
    expect(lastMatchNotePhase(recorded + LAST_MATCH_NOTE_MS, recorded)).toBe("gone");
  });
});

describe("pinnedBar", () => {
  // The screen between the header (bottom at 60) and the bar's top line (700).
  const area = { top: 60, bottom: 700 };
  const table = { top: 200, bottom: 2000 };

  it("is nothing while your row is on screen", () => {
    expect(pinnedBar({ area, table, row: { top: 400, bottom: 456 } })).toBeNull();
  });

  it("points down while your row is below the screen, and up once you've scrolled past it", () => {
    expect(pinnedBar({ area, table, row: { top: 900, bottom: 956 } })).toBe("down");
    expect(pinnedBar({ area, table: { top: -800, bottom: 1000 }, row: { top: -300, bottom: -244 } })).toBe("up");
  });

  it("counts a row as on screen when at least half of it is", () => {
    expect(pinnedBar({ area, table, row: { top: 670, bottom: 726 } })).toBeNull();
    expect(pinnedBar({ area, table, row: { top: 680, bottom: 736 } })).toBe("down");
    expect(pinnedBar({ area, table: { top: -800, bottom: 1000 }, row: { top: 40, bottom: 96 } })).toBeNull();
    expect(pinnedBar({ area, table: { top: -800, bottom: 1000 }, row: { top: 20, bottom: 76 } })).toBe("up");
  });

  it("stays over the table: nothing once the table ends above the bar or hasn't reached it", () => {
    expect(pinnedBar({ area, table: { top: -1500, bottom: 650 }, row: { top: -300, bottom: -244 } })).toBeNull();
    expect(pinnedBar({ area, table: { top: -2500, bottom: -10 }, row: { top: -300, bottom: -244 } })).toBeNull();
    expect(pinnedBar({ area, table: { top: 720, bottom: 2000 }, row: { top: 900, bottom: 956 } })).toBeNull();
  });

  it("is nothing without a row of yours", () => {
    expect(pinnedBar({ area, table, row: null })).toBeNull();
  });
});
