import "server-only";

import { validateScores } from "@/features/matches/domain/matchRules";
import type { PlayerIdentity } from "@/lib/types";
import { nameHeardIn, playerHeardIn, spokenNumbers } from "@/lib/voice/heardInSentence";
import { tokenize, UNSAID_SCORE, type VoiceProposal } from "@/lib/voice/parseMatchUtterance";
import { proposalFrom } from "@/lib/voice/playerChoices";
import type { LlmConfig } from "./config";

const TIMEOUT_MS = 15_000;

const SYSTEM_PROMPT = `You read spoken table tennis results, transcribed from Norwegian speech, and return each game: who won, who lost and the score.

Rules:
- Names must come from the roster. Pick the roster name the speaker most plausibly meant, allowing for speech-to-text spelling mistakes ("Kristian" for Christian, "Okaja" for Kaja). If fewer or more than two players are named, set winner and loser to "".
- Some players share a first name and are told apart by a letter or surname ("Morten M", "Morten K"). If the sentence gives only the shared first name, pick either of them: the app asks the user which one.
- Never invent a name or a number that is not in the sentence.
- Numbers may be digits or Norwegian words (elleve = 11, sju/syv = 7, tolv = 12, null = 0).
- "A slo B", "A vant mot B", "A banka B" mean A won. "A tapte mot B", "A ble slått av B" mean B won.
- Norwegian puts the verb before the subject after words like "så", "først", "etterpå" and "da": "så slo Stian Kristoffer" means Stian won. "han" or "hun" before a name is dialect and changes nothing: "først så slo han Stian han Kristoffer 11-6" means Stian beat Kristoffer 11-6.
- "han igjen" or "henne igjen" (him/her again) is the other player from the game before.
- Office slang: "A nulla B", "B ble nullet av A" or "B ble null av A" means A won 11-0.
- The sentence may report several games, in the order they were played. A score with no names after it ("Aksel slo Marius 11-4, 11-8") is another game between the same two players, won by whoever has the higher number in the order said. Without a pair named for each game, the games are between the two players named ("tre matcher, først vant Aksel, så Ida, så Aksel" is three games between Aksel and Ida).
- Some speakers say the same game twice in other words ("Åse vant mot Christian 11-4. Christian tapte mot Åse 11-4."). Return such a game once. Two games with the same score are only two games when the speaker says so ("11-4 og 11-4 igjen", "to ganger").
- Return the games in the order they were said. The winner has the higher score.
- scoreSaid: whether the speaker gave a score for that game. If no score is said ("først vant Aksel, så Ida"), set scoreSaid to false and both scores to 0; the game is recorded as 11-9. If a score is said but garbled, set scoreSaid to true and both scores to 0.`;

type ChatCompletion = { choices?: { message?: { content?: string | null } }[] };
/** scoreSaid is left out by older answers; missing means a score was said. */
type LlmMatch = { winner: string; loser: string; winnerScore: number; loserScore: number; scoreSaid?: boolean };

/** More than this in one recording is more likely a misreading than a real batch. */
const MAX_MATCHES = 10;

function schema(names: string[]) {
  const name = { type: "string", enum: [...names, ""] };
  const match = {
    type: "object",
    properties: {
      winner: name,
      loser: name,
      winnerScore: { type: "integer" },
      loserScore: { type: "integer" },
      scoreSaid: { type: "boolean" },
    },
    required: ["winner", "loser", "winnerScore", "loserScore", "scoreSaid"],
    additionalProperties: false,
  };
  return { type: "object", properties: { matches: { type: "array", items: match } }, required: ["matches"], additionalProperties: false };
}

/**
 * Who a name in the answer can be: that player when the sentence names them,
 * every player with the first name when only a shared one was said ("Morten"
 * for Morten M and Morten K: the user picks), nobody when it wasn't said at all.
 */
function playersHeard(name: string, transcript: string, players: PlayerIdentity[]): number[] {
  const player = players.find((candidate) => candidate.name === name);
  if (!player) return [];
  const names = players.map((candidate) => candidate.name);
  if (playerHeardIn(name, transcript, names)) return [player.id];
  const first = tokenize(name)[0];
  const namesakes = players.filter((candidate) => tokenize(candidate.name)[0] === first);
  return namesakes.length > 1 && nameHeardIn(first, transcript) ? namesakes.map((candidate) => candidate.id) : [];
}

/**
 * Checks the model's answer the way the rules would: two different roster
 * players and a valid score, and both names and both numbers heard in the
 * sentence. A game said without a score becomes 11-9.
 */
function toProposal(answer: LlmMatch, transcript: string, players: PlayerIdentity[]): VoiceProposal | null {
  const winners = playersHeard(answer.winner, transcript, players);
  const losers = playersHeard(answer.loser, transcript, players);
  // No score said: the office's 11-9, so there is no number to check.
  if (answer.scoreSaid === false) return proposalFrom(winners, losers, UNSAID_SCORE.winnerScore, UNSAID_SCORE.loserScore);
  if (validateScores(answer.winnerScore, answer.loserScore)) return null;
  const numbers = spokenNumbers(transcript);
  if (!numbers.includes(answer.winnerScore) || !numbers.includes(answer.loserScore)) return null;
  return proposalFrom(winners, losers, answer.winnerScore, answer.loserScore);
}

/**
 * Asks Azure OpenAI to read a sentence the rules couldn't, which may report
 * several matches. Structured outputs limit the names to the roster; every
 * match is still checked in code. Returns null when the model can't tell, or
 * when any match isn't one we could record: a dropped match is easy to miss
 * on the card, so the user says it again instead.
 */
export async function interpretWithLlm(
  config: LlmConfig,
  transcript: string,
  players: PlayerIdentity[],
): Promise<VoiceProposal[] | null> {
  const names = players.map((player) => player.name);
  const response = await fetch(`${config.endpoint}/openai/v1/chat/completions`, {
    method: "POST",
    headers: { "api-key": config.key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.deployment,
      temperature: 0,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Roster: ${names.join(", ")}\n\nSentence: ${transcript}` },
      ],
      response_format: { type: "json_schema", json_schema: { name: "match_result", strict: true, schema: schema(names) } },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Azure OpenAI answered ${response.status}: ${await response.text().catch(() => "")}`);
  }
  const content = ((await response.json()) as ChatCompletion).choices?.[0]?.message?.content;
  if (!content) return null;
  const { matches } = JSON.parse(content) as { matches: LlmMatch[] };
  if (!matches.length || matches.length > MAX_MATCHES) return null;
  const proposals = matches.map((match) => toProposal(match, transcript, players));
  return proposals.every((proposal) => proposal !== null) ? proposals : null;
}
