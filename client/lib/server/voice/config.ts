import "server-only";

const env = (name: string): string => (process.env[name] ?? "").trim();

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
  const endpoint = env("AZURE_SPEECH_ENDPOINT").replace(/\/+$/, "");
  const key = env("AZURE_SPEECH_KEY");
  if (!endpoint || !key) return null;
  return { endpoint, key, model: env("AZURE_SPEECH_MODEL") || null };
}

/** The LLM that reads sentences the rules can't, or null to rely on the rules alone. */
export function llmConfig(): LlmConfig | null {
  const endpoint = env("AZURE_OPENAI_ENDPOINT").replace(/\/+$/, "");
  const key = env("AZURE_OPENAI_API_KEY");
  const deployment = env("AZURE_OPENAI_DEPLOYMENT");
  if (!endpoint || !key || !deployment) return null;
  return { endpoint, key, deployment };
}
