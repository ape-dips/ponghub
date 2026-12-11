import { numbersIn, SHUTOUT_VERBS, tokenize } from "./parseMatchUtterance";

/**
 * Checks on an answer from the LLM fallback, so it can't record a player or a
 * score nobody said. The LLM is there to fix speech-to-text spelling ("Kristian"
 * for Christian), not to guess.
 */

/** A rough sound-alike key: spellings that sound the same in Norwegian end up equal. */
function soundKey(word: string): string {
  return word
    .replace(/ph/g, "f")
    .replace(/ch|ck|c|q/g, "k")
    .replace(/th/g, "t")
    .replace(/gh/g, "")
    .replace(/w/g, "v")
    .replace(/z/g, "s")
    .replace(/x/g, "ks")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
}

const soundsLike = (word: string, part: string) => editDistance(part, word) <= Math.max(1, Math.floor(part.length / 3));

/**
 * Whether some word in the sentence sounds like the name: within one edit per
 * three letters of a sound-alike key. Initials like the "M" in "Morten M" are
 * skipped when the name has a longer part to go on.
 */
export function nameHeardIn(name: string, transcript: string): boolean {
  const parts = tokenize(name).map(soundKey);
  const long = parts.filter((part) => part.length >= 3);
  const words = tokenize(transcript).map(soundKey);
  return (long.length ? long : parts).some((part) => words.some((word) => soundsLike(word, part)));
}

/** How Norwegians say the letters whose name doesn't start with the letter: "Morten Emm". */
const LETTER_NAMES: Record<string, string> = { f: "ef", l: "el", m: "em", n: "en", r: "aer", s: "es", x: "eks" };

/** Words that often follow a name and happen to start with an initial: "Morten med 11-3" is no Morten M. */
const NOT_A_SURNAME = new Set(
  ["kamp", "kampen", "kamper", "mange", "mens", "mellom", "etter", "etterpa", "forst", "fikk", "fordi", "klarte", "kunne", "skikkelig", "spilte", "tapte", "vant", "ganger", "igjen", "nulla"].map(soundKey),
);

/**
 * Whether a word tells a namesake apart: the surname, or the initial said as
 * the letter ("m", "Emm") or as a surname ("Myrland", "Knut"). Short words like
 * "med" and "mot" don't count.
 */
function tellsApart(word: string, part: string): boolean {
  if (part.length > 1) return soundsLike(word, part);
  if (word === part || word === LETTER_NAMES[part]) return true;
  return word.startsWith(part) && word.length >= 4 && !NOT_A_SURNAME.has(word) && numbersIn(word).length === 0;
}

/**
 * nameHeardIn, and when someone else on the roster has the same first name
 * ("Morten M" and "Morten K"), the word right after it must tell them apart.
 * A bare "Morten" could be either, so it is neither.
 */
export function playerHeardIn(name: string, transcript: string, roster: string[]): boolean {
  if (!nameHeardIn(name, transcript)) return false;
  const [first, second] = tokenize(name).map(soundKey);
  const namesake = roster.some((other) => other !== name && soundKey(tokenize(other)[0] ?? "") === first);
  if (!namesake || second === undefined) return true;
  const words = tokenize(transcript).map(soundKey);
  return words.some((word, i) => soundsLike(word, first) && i + 1 < words.length && tellsApart(words[i + 1], second));
}

/** "null av": how MAI-Transcribe writes "nulla" ("Aksel ble null av Mette"). */
const nullAv = (tokens: string[], i: number) => tokens[i] === "null" && tokens[i + 1] === "av";

/**
 * The numbers spoken in the sentence: digits, Norwegian number words, "elveni",
 * and "nulla" (or "null av") as 11-0 even next to other scores, since a batch can have both.
 */
export function spokenNumbers(transcript: string): number[] {
  const tokens = tokenize(transcript);
  const shutout = tokens.some((token, i) => SHUTOUT_VERBS.has(token) || nullAv(tokens, i));
  const numbers = tokens.flatMap((token, i) => (nullAv(tokens, i) ? [] : numbersIn(token)));
  return [...numbers, ...(shutout ? [11, 0] : [])];
}
