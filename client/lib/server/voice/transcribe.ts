import "server-only";

import { HttpError } from "@/lib/server/errors";
import type { SpeechConfig } from "./config";

const API_VERSION = "2025-10-15";
const TIMEOUT_MS = 15_000;

type FastTranscriptionResponse = { combinedPhrases?: { text?: string }[] };

/**
 * Azure Speech fast transcription: one synchronous call for a short clip.
 * The player names go in as a phrase list, which biases recognition towards
 * them (names are what generic models get wrong).
 */
export async function transcribe(config: SpeechConfig, audio: Blob, phrases: string[]): Promise<string> {
  const definition = {
    // The standard model takes a locale; MAI-Transcribe takes a language code.
    locales: [config.model ? "nb" : "nb-NO"],
    profanityFilterMode: "None",
    ...(phrases.length ? { phraseList: { phrases } } : {}),
    ...(config.model ? { enhancedMode: { enabled: true, model: config.model } } : {}),
  };
  const form = new FormData();
  form.append("audio", audio, "utterance.wav");
  form.append("definition", JSON.stringify(definition));

  let response: Response;
  try {
    response = await fetch(`${config.endpoint}/speechtotext/transcriptions:transcribe?api-version=${API_VERSION}`, {
      method: "POST",
      headers: { "Ocp-Apim-Subscription-Key": config.key },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    console.error("Speech-to-text request failed", error);
    throw new HttpError(502, "Could not reach the speech service");
  }
  if (!response.ok) {
    console.error("Speech-to-text answered", response.status, await response.text().catch(() => ""));
    throw new HttpError(502, `The speech service answered ${response.status}`);
  }
  const body = (await response.json()) as FastTranscriptionResponse;
  return (body.combinedPhrases ?? []).map((phrase) => phrase.text ?? "").join(" ").trim();
}
