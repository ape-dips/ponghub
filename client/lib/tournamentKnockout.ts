// The single-elimination bracket: its shape, seeding, byes, and moving winners
// through it. Pure and client-importable. Functions that take a Tournament
// change it in place; the service saves it afterwards.
import type { Tournament, TournamentMatch } from "@/lib/types";

/** Missing `stage` means a knockout match (tournaments from before groups). */
export const isKnockoutMatch = (m: TournamentMatch) => (m.stage ?? "knockout") === "knockout";

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/**
 * The seed in each round-1 slot of a bracket of `size` (a power of two). Slots
 * are paired in order, e.g. seedOrder(8) = [1, 8, 4, 5, 2, 7, 3, 6], so seeds
 * 1 and 2 can only meet in the final.
 */
export function seedOrder(size: number): number[] {
  if (size === 1) return [1];
  return seedOrder(size / 2).flatMap((seed) => [seed, size + 1 - seed]);
}

/**
 * seedOrder for a knockout fed by groups, where seeds 1..G are the group
 * winners A..G and G+1..2G the runners-up A..G. Where a runner-up would meet
 * their own group winner in round 1, they swap places with the nearest-seeded
 * runner-up that clashes with nobody. Byes stay with the best seeds.
 */
export function groupKnockoutOrder(groupCount: number, advancePerGroup: 1 | 2): number[] {
  const qualifiers = groupCount * advancePerGroup;
  const order = seedOrder(nextPowerOfTwo(qualifiers));
  const groupOf = (seed: number) => (seed > qualifiers ? null : (seed - 1) % groupCount);
  const isRunnerUp = (seed: number) => seed > groupCount && seed <= qualifiers;
  const partner = (slot: number) => slot ^ 1;
  const clashes = (slot: number) => {
    const group = groupOf(order[slot]);
    return group !== null && group === groupOf(order[partner(slot)]);
  };
  const isByeSlot = (slot: number) => groupOf(order[partner(slot)]) === null;

  for (let slot = 0; slot < order.length; slot++) {
    if (!isRunnerUp(order[slot]) || !clashes(slot)) continue;
    const candidates = order
      .map((seed, other) => ({ seed, other }))
      .filter(({ seed, other }) => isRunnerUp(seed) && partner(other) !== slot && other !== slot && !isByeSlot(other))
      .sort((a, b) => Math.abs(a.seed - order[slot]) - Math.abs(b.seed - order[slot]) || a.seed - b.seed);
    for (const { other } of candidates) {
      [order[slot], order[other]] = [order[other], order[slot]];
      if (!clashes(slot) && !clashes(other)) break;
      [order[slot], order[other]] = [order[other], order[slot]];
    }
  }
  return order;
}

/**
 * Every knockout match from round 1 to the final. `seeds[i]` is seed i + 1, or
 * null while unknown (a groups tournament before its group stage ends). A bye
 * with a known player is decided at once and that player moves on.
 */
export function buildKnockout(seeds: (number | null)[], order = seedOrder(nextPowerOfTwo(seeds.length))): TournamentMatch[] {
  const playerAt = (seed: number) => (seed <= seeds.length ? (seeds[seed - 1] ?? null) : null);
  const matches: TournamentMatch[] = [];
  for (let i = 0; i < order.length / 2; i++) {
    const isBye = order[i * 2 + 1] > seeds.length;
    const playerOneId = playerAt(order[i * 2]);
    const decided = isBye && playerOneId !== null;
    matches.push({
      id: `r0m${i}`,
      round: 0,
      position: i,
      playerOneId,
      playerTwoId: isBye ? null : playerAt(order[i * 2 + 1]),
      winnerId: decided ? playerOneId : undefined,
      scores: decided ? [[0, 0]] : undefined,
      isBye,
      stage: "knockout",
    });
  }
  const rounds = Math.log2(order.length);
  for (let round = 1; round < rounds; round++) {
    const count = order.length / 2 ** (round + 1);
    for (let i = 0; i < count; i++) {
      const feed = (position: number) => matches.find((m) => m.round === round - 1 && m.position === position)?.winnerId ?? null;
      matches.push({
        id: `r${round}m${i}`,
        round,
        position: i,
        playerOneId: feed(i * 2),
        playerTwoId: feed(i * 2 + 1),
        isBye: false,
        stage: "knockout",
      });
    }
  }
  return matches;
}

/** The knockout match the winner of `match` plays next; undefined for the final. */
export function nextKnockoutMatch(tournament: Tournament, match: TournamentMatch): TournamentMatch | undefined {
  return tournament.matches.find(
    (m) => isKnockoutMatch(m) && m.round === match.round + 1 && m.position === Math.floor(match.position / 2),
  );
}

/** Puts the winner of `match` into the next round, or completes the tournament after the final. */
export function advanceWinner(tournament: Tournament, match: TournamentMatch): void {
  const next = nextKnockoutMatch(tournament, match);
  if (!next) {
    tournament.status = "completed";
    tournament.winnerId = match.winnerId;
  } else if (match.position % 2 === 0) {
    next.playerOneId = match.winnerId ?? null;
  } else {
    next.playerTwoId = match.winnerId ?? null;
  }
}

/**
 * Takes the winner of `match` back out of later rounds, clearing every result
 * that depended on them. Returns the match records of those results, which the
 * caller deletes.
 */
export function clearDownstream(tournament: Tournament, match: TournamentMatch): number[] {
  const next = nextKnockoutMatch(tournament, match);
  if (!next) {
    tournament.status = "active";
    tournament.winnerId = undefined;
    return [];
  }
  if (match.position % 2 === 0) next.playerOneId = null;
  else next.playerTwoId = null;
  if (next.winnerId === undefined) return [];
  const stale = [...(next.matchRecordIds ?? []), ...clearDownstream(tournament, next)];
  next.winnerId = undefined;
  next.scores = undefined;
  next.format = undefined;
  next.matchRecordIds = undefined;
  return stale;
}

/** True once any knockout match that isn't a bye has a result. */
export function knockoutStarted(tournament: Tournament): boolean {
  return tournament.matches.some((m) => isKnockoutMatch(m) && !m.isBye && m.winnerId !== undefined);
}
