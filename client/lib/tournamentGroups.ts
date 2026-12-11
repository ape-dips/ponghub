// The group stage of a "groups" tournament: who goes in which group, who plays
// whom, and the group tables. Pure and client-importable, so the server uses it
// to fill the knockout and the UI uses it to show the tables.
import { buildKnockout, groupKnockoutOrder, knockoutStarted } from "@/lib/tournamentKnockout";
import type { GroupStanding, Tournament, TournamentGroup, TournamentMatch } from "@/lib/types";

export const MIN_GROUP_SIZE = 3;
const GROUP_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The most groups `players` can fill with at least three each. */
export function maxGroupCount(players: number): number {
  return Math.min(Math.floor(players / MIN_GROUP_SIZE), GROUP_LETTERS.length);
}

/** ceil(players / 4), capped so every group still has three players. */
export function defaultGroupCount(players: number): number {
  return Math.max(1, Math.min(Math.ceil(players / 4), maxGroupCount(players)));
}

/** "Group A" for index 0. */
export const groupName = (index: number) => `Group ${GROUP_LETTERS[index]}`;

/**
 * Group sizes that differ by at most one. The bigger groups come last, with
 * the lower top seeds: 10 in 3 → [3, 3, 4].
 */
export function groupSizes(players: number, groups: number): number[] {
  if (groups < 1) return [];
  const base = Math.floor(players / groups);
  const bigger = players % groups;
  return Array.from({ length: groups }, (_, i) => base + (i >= groups - bigger ? 1 : 0));
}

/**
 * The group draw (docs/how-it-works.md). Players come best seed first: the
 * top seeds, one per group, head the groups (seed 1 in A, seed 2 in B, ...),
 * so they can't knock each other out in the group stage. Everyone else is
 * shuffled and dealt into the remaining places at random. Each group lists its
 * players in seed order, which decides who is player one in a match.
 * `random` returns a number in [0, 1); the server passes a cryptographic one.
 */
export function drawGroups(seededIds: number[], groupCount: number, random: () => number): TournamentGroup[] {
  const rest = seededIds.slice(groupCount);
  // Fisher-Yates: every order of the rest is equally likely.
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const seedOf = new Map(seededIds.map((id, i) => [id, i]));
  return groupSizes(seededIds.length, groupCount).map((size, i) => ({
    id: GROUP_LETTERS[i],
    name: groupName(i),
    playerIds: [seededIds[i], ...rest.splice(0, size - 1)].sort((a, b) => seedOf.get(a)! - seedOf.get(b)!),
  }));
}

/**
 * Every pair in the group once, by the circle method, so nobody plays twice in
 * a round. `round` is the round-robin round; the better seed is player one.
 */
export function roundRobinMatches(group: TournamentGroup): TournamentMatch[] {
  const seed = (id: number) => group.playerIds.indexOf(id);
  const slots: (number | null)[] = [...group.playerIds];
  if (slots.length % 2 === 1) slots.push(null);
  const matches: TournamentMatch[] = [];
  for (let round = 0; round < slots.length - 1; round++) {
    for (let i = 0; i < slots.length / 2; i++) {
      const a = slots[i];
      const b = slots[slots.length - 1 - i];
      if (a === null || b === null) continue;
      const [one, two] = seed(a) < seed(b) ? [a, b] : [b, a];
      matches.push({
        id: `g${group.id}m${matches.length}`,
        round,
        position: matches.length,
        playerOneId: one,
        playerTwoId: two,
        isBye: false,
        stage: "group",
        groupId: group.id,
      });
    }
    // Keep the first slot fixed and rotate the rest one step.
    slots.splice(1, 0, slots.pop()!);
  }
  return matches;
}

export const isGroupMatch = (m: TournamentMatch) => m.stage === "group";

function groupMatches(tournament: Tournament, groupId: string): TournamentMatch[] {
  return tournament.matches.filter((m) => isGroupMatch(m) && m.groupId === groupId);
}

type Row = GroupStanding & { seed: number };

function emptyRow(playerId: number, seed: number): Row {
  return { playerId, seed, rank: 0, played: 0, won: 0, lost: 0, gamesWon: 0, gamesLost: 0, pointsWon: 0, pointsLost: 0 };
}

function tally(rows: Map<number, Row>, match: TournamentMatch) {
  const one = rows.get(match.playerOneId!);
  const two = rows.get(match.playerTwoId!);
  if (!one || !two) return;
  const [winner, loser] = match.winnerId === one.playerId ? [one, two] : [two, one];
  one.played++;
  two.played++;
  winner.won++;
  loser.lost++;
  for (const [a, b] of match.scores ?? []) {
    one.pointsWon += a;
    one.pointsLost += b;
    two.pointsWon += b;
    two.pointsLost += a;
    if (a > b) {
      one.gamesWon++;
      two.gamesLost++;
    } else if (b > a) {
      two.gamesWon++;
      one.gamesLost++;
    }
  }
}

/** Splits `rows` into groups level on `score`, best score first. */
function splitBy(rows: Row[], score: (row: Row) => number): Row[][] {
  const groups = new Map<number, Row[]>();
  for (const row of rows) groups.set(score(row), [...(groups.get(score(row)) ?? []), row]);
  return [...groups.keys()].sort((a, b) => b - a).map((key) => groups.get(key)!);
}

/** The tie-breaks after wins, in order (docs/how-it-works.md). */
const TIE_BREAKS: ((row: Row) => number)[] = [
  (row) => row.gamesWon - row.gamesLost,
  (row) => row.pointsWon - row.pointsLost,
];

/**
 * Orders players level on wins. Two level players: the match between them, if
 * played. Three or more skip it (head-to-head can go round in a circle). Then
 * game difference and point difference: the first that splits the players
 * decides, and every smaller group still level starts over from the top, so
 * two left level after a tie-break are split by their match. Seed is last.
 */
function breakTie(level: Row[], decided: TournamentMatch[]): Row[] {
  if (level.length < 2) return level;
  if (level.length === 2) {
    const [a, b] = level;
    const meeting = decided.find((m) => [m.playerOneId, m.playerTwoId].every((id) => id === a.playerId || id === b.playerId));
    if (meeting) return meeting.winnerId === a.playerId ? [a, b] : [b, a];
  }
  for (const score of TIE_BREAKS) {
    const groups = splitBy(level, score);
    if (groups.length > 1) return groups.flatMap((g) => breakTie(g, decided));
  }
  return [...level].sort((a, b) => a.seed - b.seed);
}

/** The group table, best first: ordered by wins, ties broken by `breakTie`. */
export function groupStandings(tournament: Tournament, groupId: string): GroupStanding[] {
  const group = tournament.groups?.find((g) => g.id === groupId);
  if (!group) return [];
  const rows = new Map(group.playerIds.map((id, seed) => [id, emptyRow(id, seed)]));
  const decided = groupMatches(tournament, groupId).filter((m) => m.winnerId !== undefined);
  for (const match of decided) tally(rows, match);

  const ordered = splitBy([...rows.values()], (row) => row.won).flatMap((level) => breakTie(level, decided));

  return ordered.map((row, i) => ({
    playerId: row.playerId,
    rank: i + 1,
    played: row.played,
    won: row.won,
    lost: row.lost,
    gamesWon: row.gamesWon,
    gamesLost: row.gamesLost,
    pointsWon: row.pointsWon,
    pointsLost: row.pointsLost,
  }));
}

/** True once every group match has a result. */
export function isGroupStageComplete(tournament: Tournament): boolean {
  const matches = tournament.matches.filter(isGroupMatch);
  return matches.length > 0 && matches.every((m) => m.winnerId !== undefined);
}

/** True once every match in the group has a result. */
export function isGroupComplete(tournament: Tournament, groupId: string): boolean {
  const matches = groupMatches(tournament, groupId);
  return matches.length > 0 && matches.every((m) => m.winnerId !== undefined);
}

/**
 * The knockout seeds, best first: the group winners in group order, then the
 * runners-up in group order (A1, B1, ..., A2, B2, ...). A group still playing
 * leaves its places null.
 */
export function groupQualifiers(tournament: Tournament): (number | null)[] {
  const groups = tournament.groups ?? [];
  const tables = groups.map((g) => (isGroupComplete(tournament, g.id) ? groupStandings(tournament, g.id) : []));
  const places = tournament.advancePerGroup ?? 2;
  const seeds: (number | null)[] = [];
  for (let place = 0; place < places; place++) {
    for (const table of tables) seeds.push(table[place]?.playerId ?? null);
  }
  return seeds;
}

/**
 * (Re)builds the knockout from the group tables, in place: every finished
 * group's qualifiers take their places, a group still playing leaves its slots
 * empty, and the stage moves to "knockout" once every group is done. Does
 * nothing to a knockout that has a result in, or to a knockout tournament.
 */
export function placeQualifiers(tournament: Tournament): void {
  const groups = tournament.groups ?? [];
  if (groups.length === 0 || knockoutStarted(tournament)) return;
  tournament.stage = isGroupStageComplete(tournament) ? "knockout" : "group";
  const order = groupKnockoutOrder(groups.length, tournament.advancePerGroup ?? 2);
  tournament.matches = [...tournament.matches.filter(isGroupMatch), ...buildKnockout(groupQualifiers(tournament), order)];
}

/**
 * For a groups tournament, which group place fills each round-1 knockout slot,
 * by match id: e.g. { r0m0: ["A1", null], r0m1: ["A2", "C2"] } (null for a bye).
 * Lets the UI label the knockout before the group stage ends.
 */
export function knockoutSlotLabels(tournament: Tournament): Record<string, [string | null, string | null]> {
  const groups = tournament.groups ?? [];
  if (groups.length === 0) return {};
  const advance = tournament.advancePerGroup ?? 2;
  const qualifiers = groups.length * advance;
  const label = (seed: number) =>
    seed > qualifiers ? null : `${groups[(seed - 1) % groups.length].id}${Math.ceil(seed / groups.length)}`;
  const order = groupKnockoutOrder(groups.length, advance);
  const labels: Record<string, [string | null, string | null]> = {};
  for (let i = 0; i < order.length / 2; i++) labels[`r0m${i}`] = [label(order[i * 2]), label(order[i * 2 + 1])];
  return labels;
}
