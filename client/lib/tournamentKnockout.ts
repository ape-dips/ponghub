// The single-elimination bracket: its shape, seeding, byes, and moving winners
// through it. Pure and client-importable. Functions that take a Tournament
// change it in place; the service saves it afterwards.
import type { Tournament, TournamentMatch } from "@/lib/types";

/** Missing `stage` means a knockout match (tournaments from before groups). */
export const isKnockoutMatch = (m: TournamentMatch) => (m.stage ?? "knockout") === "knockout";

/** The match for third place, between the semifinal losers. A knockout match, but not part of the bracket's tree. */
export const isThirdPlaceMatch = (m: TournamentMatch) => m.thirdPlace === true;

/** A match in the bracket's tree: knockout, not third place. */
const isBracketMatch = (m: TournamentMatch) => isKnockoutMatch(m) && !isThirdPlaceMatch(m);

const lastRound = (matches: TournamentMatch[]) => Math.max(...matches.filter(isBracketMatch).map((m) => m.round));

/** The player who lost a decided match, else null. */
const loserOf = (m: TournamentMatch) =>
  m.winnerId === undefined ? null : m.winnerId === m.playerOneId ? m.playerTwoId : m.playerOneId;

const clearResult = (m: TournamentMatch) => {
  m.winnerId = undefined;
  m.scores = undefined;
  m.format = undefined;
  m.matchRecordIds = undefined;
};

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
 * winners A..G and G+1..2G the runners-up A..G. Group winners and byes keep
 * their standard places. Each runner-up starts in the other half from their
 * own group winner, so the two can only meet in the final, as seeds 1 and 2:
 * a half's runner-up places go, best seed first, to the runners-up whose
 * winners are in the other half.
 */
export function groupKnockoutOrder(groupCount: number, advancePerGroup: 1 | 2): number[] {
  const qualifiers = groupCount * advancePerGroup;
  const order = seedOrder(nextPowerOfTwo(qualifiers));
  const half = order.length / 2;
  const inTopHalf = (seed: number) => order.indexOf(seed) < half;
  const isRunnerUp = (seed: number) => seed > groupCount && seed <= qualifiers;

  for (const top of [true, false]) {
    const places = order
      .map((seed, slot) => ({ seed, slot }))
      .filter(({ seed, slot }) => isRunnerUp(seed) && slot < half === top)
      .sort((a, b) => a.seed - b.seed);
    // Runner-up of group g is seed G + g + 1; their winner is seed g + 1.
    const runnersUp = Array.from({ length: groupCount }, (_, g) => g)
      .filter((g) => isRunnerUp(groupCount + g + 1) && inTopHalf(g + 1) !== top)
      .map((g) => groupCount + g + 1);
    places.forEach(({ slot }, i) => (order[slot] = runnersUp[i]));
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
  const third = thirdPlaceFor(matches);
  return third ? [...matches, third] : matches;
}

/**
 * The third-place match for a bracket: the semifinal losers, filled in from
 * semifinals already decided. Undefined when there aren't two semifinals that
 * are real matches (a bracket of two, or a semifinal that is a bye).
 */
export function thirdPlaceFor(matches: TournamentMatch[]): TournamentMatch | undefined {
  const bracket = matches.filter(isBracketMatch);
  if (bracket.length === 0) return undefined;
  const last = lastRound(bracket);
  const semis = bracket.filter((m) => m.round === last - 1).sort((a, b) => a.position - b.position);
  if (semis.length !== 2 || semis.some((m) => m.isBye)) return undefined;
  return {
    id: "third",
    round: last,
    position: 1,
    playerOneId: loserOf(semis[0]),
    playerTwoId: loserOf(semis[1]),
    isBye: false,
    stage: "knockout",
    thirdPlace: true,
  };
}

/** The tournament's third-place match, if it has one. */
export const thirdPlaceMatch = (tournament: Tournament) => tournament.matches.find(isThirdPlaceMatch);

/** The knockout match the winner of `match` plays next; undefined for the final and third place. */
export function nextKnockoutMatch(tournament: Tournament, match: TournamentMatch): TournamentMatch | undefined {
  if (isThirdPlaceMatch(match)) return undefined;
  return tournament.matches.find(
    (m) => isBracketMatch(m) && m.round === match.round + 1 && m.position === Math.floor(match.position / 2),
  );
}

/** The final is decided and so is third place, if there is one. */
const isFinished = (tournament: Tournament) => {
  const last = lastRound(tournament.matches);
  const final = tournament.matches.find((m) => isBracketMatch(m) && m.round === last);
  const third = thirdPlaceMatch(tournament);
  return final?.winnerId !== undefined && (!third || third.winnerId !== undefined);
};

const updateStatus = (tournament: Tournament) => {
  tournament.status = isFinished(tournament) ? "completed" : "active";
};

/**
 * Puts the winner of `match` into the next round, and a semifinal's loser into
 * the third-place match. The final names the champion. The tournament is
 * completed once the final and third place are both decided.
 */
export function advanceWinner(tournament: Tournament, match: TournamentMatch): void {
  if (isThirdPlaceMatch(match)) return updateStatus(tournament);
  const next = nextKnockoutMatch(tournament, match);
  if (!next) {
    tournament.winnerId = match.winnerId;
    return updateStatus(tournament);
  }
  const side = match.position % 2 === 0 ? "playerOneId" : "playerTwoId";
  next[side] = match.winnerId ?? null;
  const third = thirdPlaceMatch(tournament);
  if (third && next.round === third.round) third[side] = loserOf(match);
}

/**
 * Takes the winner of `match` back out of later rounds (and a semifinal's
 * loser out of third place), clearing every result that depended on them.
 * Returns the match records of those results, which the caller deletes.
 */
export function clearDownstream(tournament: Tournament, match: TournamentMatch): number[] {
  if (isThirdPlaceMatch(match)) {
    tournament.status = "active";
    return [];
  }
  const next = nextKnockoutMatch(tournament, match);
  if (!next) {
    tournament.status = "active";
    tournament.winnerId = undefined;
    return [];
  }
  const side = match.position % 2 === 0 ? "playerOneId" : "playerTwoId";
  next[side] = null;
  const stale: number[] = [];
  const third = thirdPlaceMatch(tournament);
  if (third && next.round === third.round) {
    third[side] = null;
    if (third.winnerId !== undefined) {
      stale.push(...(third.matchRecordIds ?? []));
      clearResult(third);
      tournament.status = "active";
    }
  }
  if (next.winnerId === undefined) return stale;
  stale.push(...(next.matchRecordIds ?? []), ...clearDownstream(tournament, next));
  clearResult(next);
  return stale;
}

/**
 * Tournaments from before third-place matches get one while they're still
 * being played, its players taken from semifinals already decided. Finished
 * ones stay as they were. Changes the tournament in place.
 */
export function addMissingThirdPlace(tournament: Tournament): void {
  if (tournament.status !== "active" || thirdPlaceMatch(tournament)) return;
  const third = thirdPlaceFor(tournament.matches);
  if (third) tournament.matches.push(third);
}

/** True once any knockout match that isn't a bye has a result. */
export function knockoutStarted(tournament: Tournament): boolean {
  return tournament.matches.some((m) => isKnockoutMatch(m) && !m.isBye && m.winnerId !== undefined);
}
