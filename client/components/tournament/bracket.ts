// Pure helpers for the tournament pages: knockout rounds, what plays next,
// and the group-stage preview in the create dialog. No React, so they are
// unit tested directly (tests/unit/tournamentBracket.test.ts).
import { isGroupMatch, maxGroupCount, MIN_GROUP_SIZE } from "@/lib/tournamentGroups";
import { isThirdPlaceMatch, thirdPlaceMatch } from "@/lib/tournamentKnockout";
import type { Tournament, TournamentMatch } from "@/lib/types";

export { isGroupMatch, thirdPlaceMatch };
export const isDecided = (m: TournamentMatch) => m.winnerId !== undefined;
/** Both players known, not a bye. */
export const hasPlayers = (m: TournamentMatch) => !m.isBye && m.playerOneId !== null && m.playerTwoId !== null;

/** Knockout matches by round, each round in bracket order. The third-place match is apart (thirdPlaceMatch). */
export function knockoutRounds(tournament: Tournament): TournamentMatch[][] {
  const knockout = tournament.matches.filter((m) => !isGroupMatch(m) && !isThirdPlaceMatch(m));
  if (knockout.length === 0) return [];
  const last = Math.max(...knockout.map((m) => m.round));
  return Array.from({ length: last + 1 }, (_, r) =>
    knockout.filter((m) => m.round === r).sort((a, b) => a.position - b.position),
  );
}

/** "Final", "Semifinal", "Quarterfinal", then "Round 1", "Round 2", … */
export function roundName(index: number, total: number): string {
  const fromEnd = total - 1 - index;
  if (fromEnd === 0) return "Final";
  if (fromEnd === 1) return "Semifinal";
  if (fromEnd === 2) return "Quarterfinal";
  return `Round ${index + 1}`;
}

/** Short label for the round picker on phones: QF, SF, Final, R1, … */
export function roundShortName(index: number, total: number): string {
  const fromEnd = total - 1 - index;
  if (fromEnd === 0) return "Final";
  if (fromEnd === 1) return "SF";
  if (fromEnd === 2) return "QF";
  return `R${index + 1}`;
}

/**
 * The round to show first: the earliest one with a match still undecided, else
 * the final. During a group stage that is round one, its players still to come.
 */
export function currentRound(rounds: TournamentMatch[][]): number {
  const open = rounds.findIndex((round) => round.some((m) => !m.isBye && !isDecided(m)));
  return open === -1 ? Math.max(rounds.length - 1, 0) : open;
}

/**
 * Matches that can be played right now, at most `limit`, and no player twice,
 * so the list reads as "who's at the tables next". Group matches come in
 * round-robin order, taking turns between groups so every table is busy. When
 * the group matches are played in any order there is no queue for them: the
 * players pick their own time, and only the knockout is listed. Knockout
 * matches wait for the whole group stage, even once both players are placed.
 */
export function upNext(tournament: Tournament, limit = 4): TournamentMatch[] {
  const open = tournament.matches.filter((m) => hasPlayers(m) && !isDecided(m) && !(tournament.anyOrder && isGroupMatch(m)));
  const byGroup = new Map<string, TournamentMatch[]>();
  for (const m of open.filter(isGroupMatch)) {
    byGroup.set(m.groupId ?? "", [...(byGroup.get(m.groupId ?? "") ?? []), m]);
  }
  const groups = [...byGroup.values()];
  const interleaved: TournamentMatch[] = [];
  for (let i = 0; groups.some((g) => i < g.length); i++) {
    for (const g of groups) if (g[i]) interleaved.push(g[i]);
  }
  // Third place is played before the final, as at the big tournaments.
  const knockout = open
    .filter((m) => !isGroupMatch(m) && tournament.stage !== "group")
    .sort((a, b) => a.round - b.round || Number(isThirdPlaceMatch(b)) - Number(isThirdPlaceMatch(a)) || a.position - b.position);

  const busy = new Set<number>();
  const next: TournamentMatch[] = [];
  for (const m of [...interleaved, ...knockout]) {
    if (next.length === limit) break;
    if (busy.has(m.playerOneId!) || busy.has(m.playerTwoId!)) continue;
    busy.add(m.playerOneId!);
    busy.add(m.playerTwoId!);
    next.push(m);
  }
  return next;
}

/**
 * The latest results, newest first: decided matches by their newest match
 * record id (ids only go up, #139, and an edited result gets new ones). Byes
 * have no record and are left out.
 */
export function latestResults(tournament: Tournament, limit = 3): TournamentMatch[] {
  const newest = (m: TournamentMatch) => Math.max(...(m.matchRecordIds ?? []));
  return tournament.matches
    .filter((m) => !m.isBye && isDecided(m) && (m.matchRecordIds?.length ?? 0) > 0)
    .sort((a, b) => newest(b) - newest(a))
    .slice(0, limit);
}

/** Ids of the matches the champion won: their path to the title. */
export function championPath(tournament: Tournament): Set<string> {
  if (tournament.winnerId === undefined) return new Set();
  return new Set(
    tournament.matches.filter((m) => !isGroupMatch(m) && !m.isBye && m.winnerId === tournament.winnerId).map((m) => m.id),
  );
}

// ─── Create dialog: the group stage preview ─────────────────────────────────

/** Why the group options can't make a tournament, or null when they can. */
export function groupProblem(players: number, groups: number, advance: 1 | 2): string | null {
  if (players < MIN_GROUP_SIZE) return `Groups need at least ${MIN_GROUP_SIZE} players.`;
  if (groups > maxGroupCount(players)) return `${players} players make at most ${maxGroupCount(players)} groups of ${MIN_GROUP_SIZE}.`;
  if (groups * advance < 2) return "At least two players must advance.";
  return null;
}

/** A group's matches as listed: round order, or the ones still to play first when the order is free. */
export function groupListOrder(matches: TournamentMatch[], anyOrder: boolean): TournamentMatch[] {
  if (!anyOrder) return matches;
  return [...matches.filter((m) => !isDecided(m)), ...matches.filter(isDecided)];
}
