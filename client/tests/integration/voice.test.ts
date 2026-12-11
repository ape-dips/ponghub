import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { login, request } from "./harness/api";
import { addPlayers } from "./harness/scenario";

// Azure is the one thing these tests stub: fetch is the boundary to it.
let api: Awaited<ReturnType<typeof login>>;
let Ida: number;
let Aksel: number;
let azure: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  api = await login();
  ({ Ida, Aksel } = await addPlayers(api, "Ida", "Aksel", "Jørgen Solberg"));
  azure = vi.fn();
  vi.stubGlobal("fetch", azure);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const transcription = (text: string) => json({ durationMilliseconds: 2000, combinedPhrases: [{ text }], phrases: [] });
const completion = (...matches: unknown[]) => json({ choices: [{ message: { content: JSON.stringify({ matches }) } }] });

const useSpeech = (model?: string) => {
  vi.stubEnv("AZURE_SPEECH_ENDPOINT", "https://speech.example.com/");
  vi.stubEnv("AZURE_SPEECH_KEY", "speech-key");
  if (model) vi.stubEnv("AZURE_SPEECH_MODEL", model);
};
const useLlm = () => {
  vi.stubEnv("AZURE_OPENAI_ENDPOINT", "https://llm.example.com");
  vi.stubEnv("AZURE_OPENAI_API_KEY", "llm-key");
  vi.stubEnv("AZURE_OPENAI_DEPLOYMENT", "gpt-mini");
};

const wav = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0]);
const upload = (body: Uint8Array) =>
  request("POST", "/backend/voice", { body, token: api.token, headers: { "Content-Type": "audio/wav" } });
const interpret = (transcript: unknown) => api.post("/backend/voice/interpret", { transcript });

describe("interpreting a sentence", () => {
  it("reads a plain sentence with the rules, without calling Azure", async () => {
    useLlm();
    const res = await interpret("Ida slo Aksel elleve seks");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      transcript: "Ida slo Aksel elleve seks",
      proposals: [{ winnerId: Ida, loserId: Aksel, winnerScore: 11, loserScore: 6, source: "rules" }],
      reason: null,
    });
    expect(azure).not.toHaveBeenCalled();
  });

  it("says why when the rules can't read it and no LLM is set up", async () => {
    const res = await interpret("Ida slo Axel 11-6");
    expect(res.body).toEqual({ transcript: "Ida slo Axel 11-6", proposals: [], reason: "players" });
    expect(azure).not.toHaveBeenCalled();
  });

  it("asks the LLM, limited to roster names, when the rules can't read it", async () => {
    useLlm();
    azure.mockResolvedValue(completion({ winner: "Aksel", loser: "Ida", winnerScore: 11, loserScore: 8 }));
    const res = await interpret("Axel knuste Ida elleve åtte");
    expect(res.body).toEqual({
      transcript: "Axel knuste Ida elleve åtte",
      proposals: [{ winnerId: Aksel, loserId: Ida, winnerScore: 11, loserScore: 8, source: "llm" }],
      reason: null,
    });

    expect(azure).toHaveBeenCalledTimes(1);
    const [url, init] = azure.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://llm.example.com/openai/v1/chat/completions");
    expect(new Headers(init.headers).get("api-key")).toBe("llm-key");
    const sent = JSON.parse(init.body as string);
    expect(sent.model).toBe("gpt-mini");
    expect(sent.response_format.json_schema.strict).toBe(true);
    expect(sent.response_format.json_schema.schema.properties.matches.items.properties.winner.enum).toEqual(["Ida", "Aksel", "Jørgen Solberg", ""]);
    expect(sent.messages[1].content).toContain("Axel knuste Ida elleve åtte");
  });

  it.each([
    ["can't tell", { winner: "", loser: "", winnerScore: 0, loserScore: 0 }],
    ["answers no match at all", undefined],
    ["names someone outside the roster", { winner: "Henrik", loser: "Ida", winnerScore: 11, loserScore: 8 }],
    ["names the same player twice", { winner: "Ida", loser: "Ida", winnerScore: 11, loserScore: 8 }],
    ["gives a score no match ends on", { winner: "Aksel", loser: "Ida", winnerScore: 11, loserScore: 10 }],
  ])("proposes nothing when the LLM %s", async (_label, answer) => {
    useLlm();
    azure.mockResolvedValue(answer ? completion(answer) : completion());
    const res = await interpret("Axel knuste Ida");
    expect(res.body).toEqual({ transcript: "Axel knuste Ida", proposals: [], reason: "players" });
  });

  it("reads several matches said in one go, in order", async () => {
    useLlm();
    azure.mockResolvedValue(
      completion(
        { winner: "Ida", loser: "Aksel", winnerScore: 11, loserScore: 4 },
        { winner: "Ida", loser: "Aksel", winnerScore: 11, loserScore: 8 },
        { winner: "Aksel", loser: "Ida", winnerScore: 11, loserScore: 5 },
      ),
    );
    const transcript = "Ida slo Aksel elleve fire, elleve åtte, og så vant Aksel 11-5";
    expect((await interpret(transcript)).body).toEqual({
      transcript,
      proposals: [
        { winnerId: Ida, loserId: Aksel, winnerScore: 11, loserScore: 4, source: "llm" },
        { winnerId: Ida, loserId: Aksel, winnerScore: 11, loserScore: 8, source: "llm" },
        { winnerId: Aksel, loserId: Ida, winnerScore: 11, loserScore: 5, source: "llm" },
      ],
      reason: null,
    });
  });

  it("records 11-9 for a game said without a score, as the office does", async () => {
    useLlm();
    azure.mockResolvedValue(
      completion(
        { winner: "Ida", loser: "Aksel", winnerScore: 11, loserScore: 4, scoreSaid: true },
        { winner: "Aksel", loser: "Ida", winnerScore: 0, loserScore: 0, scoreSaid: false },
      ),
    );
    const transcript = "to matcher, først slo Ida Aksel elleve fire, så vant Aksel";
    expect((await interpret(transcript)).body).toEqual({
      transcript,
      proposals: [
        { winnerId: Ida, loserId: Aksel, winnerScore: 11, loserScore: 4, source: "llm" },
        { winnerId: Aksel, loserId: Ida, winnerScore: 11, loserScore: 9, source: "llm" },
      ],
      reason: null,
    });
    const body = JSON.parse((azure.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.response_format.json_schema.schema.properties.matches.items.required).toContain("scoreSaid");
  });

  it("still refuses a score that was said but not made out", async () => {
    useLlm();
    azure.mockResolvedValue(completion({ winner: "Ida", loser: "Aksel", winnerScore: 0, loserScore: 0, scoreSaid: true }));
    const transcript = "Ida slo Aksel elle";
    expect((await interpret(transcript)).body).toEqual({ transcript, proposals: [], reason: "score" });
  });

  it("proposes none of the matches when one of them fails the checks", async () => {
    useLlm();
    azure.mockResolvedValue(
      completion(
        { winner: "Ida", loser: "Aksel", winnerScore: 11, loserScore: 4 },
        { winner: "Aksel", loser: "Ida", winnerScore: 11, loserScore: 9 },
      ),
    );
    const transcript = "Ida slo Aksel elleve fire og så vant Aksel elleve";
    // The reason is the rules' reading of the whole sentence; they can't tell who won with Aksel said twice.
    expect((await interpret(transcript)).body).toEqual({ transcript, proposals: [], reason: "players" });
  });

  it.each([
    ["a player nobody said", "Ida knuste grid elleve to", { winner: "Ida", loser: "Jørgen Solberg", winnerScore: 11, loserScore: 2 }, "players"],
    ["a score nobody said", "Ida slo Aksel elle", { winner: "Ida", loser: "Aksel", winnerScore: 11, loserScore: 0 }, "score"],
  ])("proposes nothing when the LLM guesses %s", async (_label, transcript, answer, reason) => {
    useLlm();
    azure.mockResolvedValue(completion(answer));
    expect((await interpret(transcript)).body).toEqual({ transcript, proposals: [], reason });
  });

  it("asks which Morten when the LLM picks one but only the shared first name was said", async () => {
    useLlm();
    const { "Morten M": mortenM, "Morten K": mortenK } = await addPlayers(api, "Morten M", "Morten K");
    azure.mockResolvedValue(
      completion(
        { winner: "Ida", loser: "Morten M", winnerScore: 11, loserScore: 4, scoreSaid: true },
        { winner: "Ida", loser: "Morten M", winnerScore: 11, loserScore: 6, scoreSaid: true },
      ),
    );
    const transcript = "hun Ida slo han Morten 11-4 og 11-6";
    const choice = { winnerId: Ida, loserId: 0, choices: { loser: [mortenM, mortenK] }, source: "llm" };
    expect((await interpret(transcript)).body).toEqual({
      transcript,
      proposals: [
        { ...choice, winnerScore: 11, loserScore: 4 },
        { ...choice, winnerScore: 11, loserScore: 6 },
      ],
      reason: null,
    });
    expect(JSON.parse((azure.mock.calls[0] as [string, RequestInit])[1].body as string).temperature).toBe(0);
  });

  it("asks which Morten without the LLM when the rules read the rest", async () => {
    useLlm();
    const { "Morten M": mortenM, "Morten K": mortenK } = await addPlayers(api, "Morten M", "Morten K");
    const transcript = "hun Ida nulla han Morten";
    expect((await interpret(transcript)).body).toEqual({
      transcript,
      proposals: [{ winnerId: Ida, loserId: 0, winnerScore: 11, loserScore: 0, choices: { loser: [mortenM, mortenK] }, source: "rules" }],
      reason: null,
    });
    expect(azure).not.toHaveBeenCalled();
  });

  it("falls back to the rules' reason when the LLM is down", async () => {
    useLlm();
    vi.spyOn(console, "error").mockImplementation(() => {});
    azure.mockResolvedValue(json({ error: "busy" }, 429));
    const res = await interpret("Ida slo Aksel elle");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ transcript: "Ida slo Aksel elle", proposals: [], reason: "score" });
  });

  it.each([
    ["missing", undefined],
    ["blank", "   "],
    ["not text", 42],
    ["too long", "a".repeat(2001)],
  ])("rejects a %s transcript", async (_label, transcript) => {
    expect((await interpret(transcript)).status).toBe(400);
  });
});

describe("transcribing a recording", () => {
  it("answers 503 when speech-to-text isn't set up", async () => {
    const res = await upload(wav);
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Voice recording is not set up" });
  });

  it("sends the audio with the roster as a phrase list, and reads the transcript", async () => {
    useSpeech();
    azure.mockResolvedValue(transcription("Aksel slo Ida 11-4."));
    const res = await upload(wav);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      transcript: "Aksel slo Ida 11-4.",
      proposals: [{ winnerId: Aksel, loserId: Ida, winnerScore: 11, loserScore: 4, source: "rules" }],
      reason: null,
    });

    const [url, init] = azure.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://speech.example.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15");
    expect(new Headers(init.headers).get("Ocp-Apim-Subscription-Key")).toBe("speech-key");
    const form = init.body as FormData;
    expect(JSON.parse(form.get("definition") as string)).toEqual({
      locales: ["nb-NO"],
      profanityFilterMode: "None",
      phraseList: { phrases: ["Ida", "Aksel", "Jørgen Solberg"] },
    });
    const audio = form.get("audio") as File;
    expect(new Uint8Array(await audio.arrayBuffer())).toEqual(wav);
  });

  it("uses an enhanced model when one is configured", async () => {
    useSpeech("MAI-Transcribe-2.5");
    azure.mockResolvedValue(transcription("Ida slo Aksel 11-6"));
    await upload(wav);
    const form = (azure.mock.calls[0] as [string, RequestInit])[1].body as FormData;
    expect(JSON.parse(form.get("definition") as string)).toMatchObject({
      locales: ["nb"],
      enhancedMode: { enabled: true, model: "MAI-Transcribe-2.5" },
    });
  });

  it("says so when the recording had no words", async () => {
    useSpeech();
    azure.mockResolvedValue(json({ durationMilliseconds: 2000, combinedPhrases: [], phrases: [] }));
    expect((await upload(wav)).body).toEqual({ transcript: "", proposals: [], reason: "silence" });
  });

  it("answers 502 when the speech service fails", async () => {
    useSpeech();
    vi.spyOn(console, "error").mockImplementation(() => {});
    azure.mockResolvedValue(json({ error: "nope" }, 500));
    const res = await upload(wav);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: "The speech service answered 500" });
  });

  it("keeps each recording and what was read from it when a clips folder is set", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ponghub-clips-"));
    try {
      useSpeech();
      vi.stubEnv("PONGHUB_VOICE_CLIPS_DIR", dir);
      azure.mockResolvedValueOnce(transcription("Aksel slo Ida 11-4.")).mockResolvedValueOnce(transcription("Ida og noen"));
      await upload(wav);
      await upload(wav);

      const log = readFileSync(path.join(dir, "log.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
      expect(log.map(({ transcript, read, reason }) => ({ transcript, read, reason }))).toEqual([
        { transcript: "Aksel slo Ida 11-4.", read: "Aksel 11-4 Ida (rules)", reason: null },
        { transcript: "Ida og noen", read: null, reason: "players" },
      ]);
      expect(new Uint8Array(readFileSync(path.join(dir, log[0].file)))).toEqual(wav);
      expect(log[0].file).not.toBe(log[1].file);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects an empty or oversized upload without calling Azure", async () => {
    useSpeech();
    expect((await upload(new Uint8Array())).status).toBe(400);
    expect((await upload(new Uint8Array(2 * 1024 * 1024 + 1))).status).toBe(413);
    expect(azure).not.toHaveBeenCalled();
  });
});
