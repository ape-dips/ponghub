import { validateScores } from "@/features/matches/domain/matchRules";
import type { PlayerIdentity } from "@/lib/types";
import { proposalFrom, type Choices } from "./playerChoices";

/** What a spoken result proposes, from the winner's side. */
export type VoiceProposal = {
  winnerId: number;
  loserId: number;
  winnerScore: number;
  loserScore: number;
  /** Only a first name two players share was said ("Morten"): the user picks, and that side's id is 0 until then. */
  choices?: Choices;
};

/** players: not exactly two known players. score: not exactly two numbers. invalid-score: two numbers no match can end on. */
export type UtteranceProblem = "players" | "score" | "invalid-score";

export type ParsedUtterance = { ok: true; proposal: VoiceProposal } | { ok: false; reason: UtteranceProblem };

/**
 * Folds case and the letters speech-to-text and keyboards disagree on, so
 * "Åse" matches "Ase" and "Jørgen" matches "Jorgen".
 */
export function normalizeSpoken(text: string): string {
  return text
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

export const tokenize = (text: string): string[] => normalizeSpoken(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Norwegian number words up to the deuce scores people say aloud. "en"/"ett"
 * (one) are left out: they are also the article, and 11-1 is rare enough to
 * leave to the fallback.
 */
const UNITS = ["null", "", "to", "tre", "fire", "fem", "seks", "sju", "atte", "ni"];
const TEENS = ["ti", "elleve", "tolv", "tretten", "fjorten", "femten", "seksten", "sytten", "atten", "nitten"];
const NUMBER_WORDS = new Map<string, number>([
  ...UNITS.flatMap((word, n) => (word ? [[word, n] as [string, number]] : [])),
  ["syv", 7],
  ...TEENS.map((word, n) => [word, n + 10] as [string, number]),
  ["tjue", 20],
  ["tyve", 20],
  ...UNITS.slice(1).flatMap((word, n) => (word ? [[`tjue${word}`, 21 + n] as [string, number]] : [])),
  ["tjueen", 21],
  ["tjueene", 21],
]);

const toNumber = (token: string): number | null =>
  /^\d+$/.test(token) ? Number(token) : (NUMBER_WORDS.get(token) ?? null);

/** The winner's half of a score said as one word: "elveni" is "elleve ni" run together. */
const WINNING_SCORES = new Map<string, number>([
  ["ti", 10], ["elleve", 11], ["ellev", 11], ["elve", 11], ["tolv", 12], ["tretten", 13], ["fjorten", 14], ["femten", 15],
]);

/** The numbers in one token: a number, two run together ("elveni"), or none. */
export function numbersIn(token: string): number[] {
  const number = toNumber(token);
  if (number !== null) return [number];
  for (const [word, high] of WINNING_SCORES) {
    const low = token.startsWith(word) ? NUMBER_WORDS.get(token.slice(word.length)) : undefined;
    if (low !== undefined) return [high, low];
  }
  return [];
}

/** When nobody remembers the score, the office records 11-9. */
export const UNSAID_SCORE = { winnerScore: 11, loserScore: 9 } as const;

/** "Å nulle noen": office slang for winning 11-0. */
export const SHUTOUT_VERBS = new Set(["nulla", "nulle", "nuller", "nullet", "nullede", "nulte"]);

/** Every number said in the sentence, with "nulla" counting as 11-0 when no score is said. */
export function numbersSaid(transcript: string): number[] {
  const tokens = tokenize(transcript);
  const numbers = tokens.flatMap(numbersIn);
  return numbers.length === 0 && tokens.some((token) => SHUTOUT_VERBS.has(token)) ? [11, 0] : numbers;
}

/** The first player named won. */
const WIN_VERBS = new Set(["slo", "slar", "slatt", "vant", "vinner", "banka", "banket", "knuste", "beat", "beats", "won", "wins"]);
/** The first player named lost. */
const LOSS_VERBS = new Set(["tapte", "taper", "tapt", "lost", "loses"]);
/** "ble slått av": the first player named lost. */
const PASSIVE = new Set(["ble", "blei", "vart"]);

/** ids: who the words can mean. Several for a first name two players share ("Morten"). */
type Phrase = { tokens: string[]; ids: number[] };

/** Every way a player can be named: the full name, and the first name (shared or not). */
function phrasesFor(players: PlayerIdentity[]): Phrase[] {
  const named = players.map((player) => ({ id: player.id, tokens: tokenize(player.name) })).filter((p) => p.tokens.length);
  const firstNames = new Map<string, number[]>();
  for (const { id, tokens } of named) {
    firstNames.set(tokens[0], [...(firstNames.get(tokens[0]) ?? []), id]);
  }
  const phrases: Phrase[] = named.map(({ id, tokens }) => ({ ids: [id], tokens }));
  for (const [first, ids] of firstNames) {
    if (named.some((p) => p.tokens.length === 1 && p.tokens[0] === first)) continue;
    phrases.push({ tokens: [first], ids });
  }
  // Longest first, so "Morten M" wins over an ambiguous "Morten".
  return phrases.sort((a, b) => b.tokens.length - a.tokens.length);
}

const matchesAt = (tokens: string[], at: number, phrase: Phrase) =>
  phrase.tokens.every((token, i) => tokens[at + i] === token);

/** trailing: how many words come after the last name. */
type Scan = { mentions: number[][]; verb: "win" | "loss" | null; trailing: number };

function scan(tokens: string[], phrases: Phrase[]): Scan {
  const result: Scan = { mentions: [], verb: null, trailing: 0 };
  let passive = false;
  for (let i = 0; i < tokens.length; ) {
    const phrase = phrases.find((p) => matchesAt(tokens, i, p));
    if (phrase) {
      result.mentions.push(phrase.ids);
      result.trailing = 0;
      i += phrase.tokens.length;
      continue;
    }
    result.trailing += 1;
    const token = tokens[i];
    if (PASSIVE.has(token)) passive = true;
    else if (!result.verb && (WIN_VERBS.has(token) || SHUTOUT_VERBS.has(token))) result.verb = passive ? "loss" : "win";
    else if (!result.verb && LOSS_VERBS.has(token)) result.verb = "loss";
    i += 1;
  }
  return result;
}

/**
 * Reads a spoken result such as "Aksel slo Marius 11-6" against the roster.
 * Only answers when the sentence is unambiguous: two different known players
 * (a first name two players share is left for the user to pick),
 * two numbers and a score a match can end on, or a word saying who won and
 * nothing after the second name (no score said: recorded as 11-9). Anything else is left to the
 * caller (the LLM fallback, or asking again).
 */
export function parseMatchUtterance(transcript: string, players: PlayerIdentity[]): ParsedUtterance {
  const { mentions, verb, trailing } = scan(tokenize(transcript), phrasesFor(players));
  const numbers = numbersSaid(transcript);
  const [first, second] = mentions;
  if (mentions.length !== 2) return { ok: false, reason: "players" };
  const propose = (firstWon: boolean, winnerScore: number, loserScore: number): ParsedUtterance => {
    const proposal = firstWon ? proposalFrom(first, second, winnerScore, loserScore) : proposalFrom(second, first, winnerScore, loserScore);
    return proposal ? { ok: true, proposal } : { ok: false, reason: "players" };
  };
  // "Aksel slo Marius" and nothing after: no score was said. Words after the names may be one it can't read.
  if (numbers.length === 0 && verb && trailing === 0) {
    return propose(verb === "win", UNSAID_SCORE.winnerScore, UNSAID_SCORE.loserScore);
  }
  if (!proposalFrom(first, second, 11, 0)) return { ok: false, reason: "players" };
  if (numbers.length !== 2) return { ok: false, reason: "score" };

  const high = Math.max(...numbers);
  const low = Math.min(...numbers);
  if (validateScores(high, low)) return { ok: false, reason: "invalid-score" };
  const firstWon = verb === "win" ? true : verb === "loss" ? false : numbers[0] > numbers[1];
  return propose(firstWon, high, low);
}
