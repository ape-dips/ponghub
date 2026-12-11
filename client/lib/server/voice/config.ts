import "server-only";

// Each variable is written out as process.env.NAME: on Vercel, next.config.ts
// builds the non-secret ones in from .env.vercel.*, and only replaces it spelt out.
const clean = (value: string | undefined): string => (value ?? "").trim();

export type SpeechConfig = {
  /** The Speech (Foundry) resource, e.g. https://<name>.cognitiveservices.azure.com */
  endpoint: string;
  key: string;
  /** An enhanced-mode model such as MAI-Transcribe-2.5; null uses the standard nb-NO model. */
  model: string | null;
};

export type LlmConfig = {
  /** The Azure OpenAI resource, e.g. https://<name>.openai.azure.com */
  endpoint: string;
  key: string;
  deployment: string;
};

/** Speech-to-text, or null when voice recording isn't set up. */
export function speechConfig(): SpeechConfig | null {
  const endpoint = clean(process.env.AZURE_SPEECH_ENDPOINT).replace(/\/+$/, "");
  const key = clean(process.env.AZURE_SPEECH_KEY);
  if (!endpoint || !key) return null;
  return { endpoint, key, model: clean(process.env.AZURE_SPEECH_MODEL) || null };
}

/** The LLM that reads sentences the rules can't, or null to rely on the rules alone. */
export function llmConfig(): LlmConfig | null {
  const endpoint = clean(process.env.AZURE_OPENAI_ENDPOINT).replace(/\/+$/, "");
  const key = clean(process.env.AZURE_OPENAI_API_KEY);
  const deployment = clean(process.env.AZURE_OPENAI_DEPLOYMENT);
  if (!endpoint || !key || !deployment) return null;
  return { endpoint, key, deployment };
}
