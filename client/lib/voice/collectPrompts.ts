/**
 * Results for the clip collection page (/match/voice/collect): a speaker is
 * shown one result at a time and reads it in however they like. The clips
 * become test data for `pnpm voice:eval` and the phrase list.
 */

export type PromptMatch = { winner: string; loser: string; winnerScore: number; loserScore: number };

/** What to read out: one match, or several in one go. How to say it is up to the reader. */
export type CollectPrompt = { matches: PromptMatch[] };

type Random = () => number;

const pick = <T>(items: readonly T[], random: Random): T => items[Math.floor(random() * items.length)];

function pair(names: string[], random: Random): [string, string] {
  const first = pick(names, random);
  const second = pick(
    names.filter((name) => name !== first),
    random,
  );
  return [first, second];
}

/** 11-1 to 11-9: the everyday result. */
const plainScore = (random: Random): [number, number] => [11, 1 + Math.floor(random() * 9)];
/** 12-10 to 15-13, and 11-9. */
const closeScore = (random: Random): [number, number] => pick([[11, 9], [12, 10], [13, 11], [14, 12], [15, 13]] as const, random) as [number, number];

const game = ([winner, loser]: [string, string], [winnerScore, loserScore]: [number, number]): PromptMatch => ({
  winner,
  loser,
  winnerScore,
  loserScore,
});

/** Mostly plain results, with the hard cases mixed in: close scores, 11-0 and several matches at once. */
function makeMatches(names: string[], random: Random): PromptMatch[] {
  const kind = random();
  const players = pair(names, random);
  const swapped: [string, string] = [players[1], players[0]];
  if (kind < 0.5) return [game(players, plainScore(random))];
  if (kind < 0.65) return [game(players, closeScore(random))];
  if (kind < 0.75) return [game(players, [11, 0])];
  if (kind < 0.9) {
    // A series between the same two: "Aksel slo Marius 11-4, 11-8, og så vant Marius 11-5".
    const games = [game(players, plainScore(random)), game(random() < 0.5 ? players : swapped, plainScore(random))];
    return random() < 0.5 ? games : [...games, game(random() < 0.5 ? players : swapped, closeScore(random))];
  }
  return [game(players, plainScore(random)), game(pair(names, random), plainScore(random))];
}

export function makePrompts(names: string[], count: number, random: Random = Math.random): CollectPrompt[] {
  if (new Set(names).size < 2) return [];
  return Array.from({ length: count }, () => ({ matches: makeMatches(names, random) }));
}

/** "Aksel 11-4 Marius; Marius 12-10 Aksel": the form `pnpm voice:eval` compares with. */
export const expectedText = (matches: PromptMatch[]) =>
  matches.map((match) => `${match.winner} ${match.winnerScore}-${match.loserScore} ${match.loser}`).join("; ");
