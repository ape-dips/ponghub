import { describe, expect, it } from "vitest";
import { buildDataset, DATASETS } from "../../scripts/seed-data.mjs";

type Player = { id: number; name: string };
type Match = { id: number; recorded_at: string; players: [number, number]; winner: number; scores: [number, number] };
type Season = { id: number; startDate: string; endDate: string; isActive: boolean };
type Dataset = { players: Player[]; matches: Match[]; seasons: Season[] };

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

/** mulberry32, the same PRNG the visual suite preloads. */
function seeded(seed = 0x5eed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const build = (name: string): Dataset => buildDataset(name, { now: NOW, random: seeded() }) as Dataset;

const matchCounts = ({ players, matches }: Dataset) =>
  new Map(players.map((p) => [p.id, matches.filter((m) => m.players.includes(p.id)).length]));

function expectConsistent(data: Dataset) {
  const ids = new Set(data.players.map((p) => p.id));
  expect(new Set(data.matches.map((m) => m.id)).size).toBe(data.matches.length);
  for (const match of data.matches) {
    expect(ids.has(match.players[0]) && ids.has(match.players[1])).toBe(true);
    expect(match.players[0]).not.toBe(match.players[1]);
    const winnerScore = match.scores[match.players.indexOf(match.winner)];
    const loserScore = match.scores[1 - match.players.indexOf(match.winner)];
    expect(winnerScore).toBeGreaterThan(loserScore);
    expect(winnerScore).toBeGreaterThanOrEqual(11);
  }
  expect(data.seasons.filter((s) => s.isActive)).toHaveLength(1);
}

describe("seed datasets", () => {
  it("lists the datasets the seed script accepts", () => {
    expect(DATASETS).toEqual(["office", "stress", "empty"]);
  });

  it("office: the 17-player sample league and 145 matches", () => {
    const data = build("office");
    expect(data.players).toHaveLength(17);
    expect(data.players[0].name).toBe("Marius");
    expect(data.matches).toHaveLength(145);
    expectConsistent(data);
  });

  it("stress: long, short and non-ASCII names", () => {
    const names = build("stress").players.map((p) => p.name);
    expect(names.length).toBeGreaterThanOrEqual(40);
    expect(Math.max(...names.map((n) => n.length))).toBeGreaterThanOrEqual(40);
    expect(names.some((n) => !n.includes(" ") && n.length >= 30)).toBe(true);
    expect(names.some((n) => n.length <= 2)).toBe(true);
    expect(names.some((n) => /[øæå]/i.test(n))).toBe(true);
    expect(Math.max(...names.map((n) => n.length))).toBeLessThanOrEqual(100);
  });

  it("stress: a player with no matches, one with a single match, deuce scores and a long history", () => {
    const data = build("stress");
    const counts = [...matchCounts(data).values()];
    expect(counts.filter((c) => c === 0)).toHaveLength(1);
    expect(counts.filter((c) => c === 1)).toHaveLength(1);
    expect(data.matches.some((m) => Math.min(...m.scores) >= 13)).toBe(true);
    expect(data.matches.length).toBeGreaterThanOrEqual(300);
    expectConsistent(data);
  });

  it("stress: every match falls inside a season", () => {
    const data = build("stress");
    for (const match of data.matches) {
      const at = Date.parse(match.recorded_at);
      expect(data.seasons.some((s) => Date.parse(s.startDate) <= at && at < Date.parse(s.endDate))).toBe(true);
    }
  });

  it("empty: an active season with no players or matches", () => {
    const data = build("empty");
    expect(data.players).toEqual([]);
    expect(data.matches).toEqual([]);
    expectConsistent(data);
  });

  it("is deterministic for a given clock and random source", () => {
    for (const name of DATASETS) expect(build(name)).toEqual(build(name));
  });

  it("rejects an unknown dataset", () => {
    expect(() => buildDataset("nope")).toThrow('Unknown dataset "nope". Use one of: office, stress, empty');
  });
});
