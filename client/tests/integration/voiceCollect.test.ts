import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { login, request } from "./harness/api";

// The clip collection page (/match/voice/collect) saves each reading with the
// result it was meant to say, for `pnpm voice:eval`. Local only. Readers are
// anonymous: the page sends a random session id, and each new session gets the
// next number.
let token: string | null;
let dir: string;

beforeEach(async () => {
  ({ token } = await login());
  dir = mkdtempSync(path.join(tmpdir(), "ponghub-collect-"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const wav = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
const save = (query: Record<string, string>, body: Uint8Array = wav) =>
  request("POST", `/backend/voice/collect?${new URLSearchParams(query)}`, {
    body,
    token,
    headers: { "Content-Type": "audio/wav" },
  });
const expectedJson = () => JSON.parse(readFileSync(path.join(dir, "expected.json"), "utf8")) as Record<string, string>;

describe("saving a collected clip", () => {
  it("keeps the recording with the result it was meant to say, ready for pnpm voice:eval", async () => {
    vi.stubEnv("PONGHUB_VOICE_CLIPS_DIR", dir);
    const first = await save({ session: "k3x9q2", expected: "Aksel 11-4 Marius" });
    const second = await save({ session: "k3x9q2", expected: "Aksel 11-4 Marius; Marius 12-10 Aksel" });
    expect([first.status, second.status]).toEqual([200, 200]);

    const expected = expectedJson();
    const files = Object.keys(expected);
    expect(Object.values(expected)).toEqual(["Aksel 11-4 Marius", "Aksel 11-4 Marius; Marius 12-10 Aksel"]);
    expect(files[0]).toMatch(/^01-.+-aksel-11-4-marius\.wav$/);
    expect(files[1]).toMatch(/^01-.+-aksel-11-4-marius-marius-12-10-aksel\.wav$/);
    expect(new Uint8Array(readFileSync(path.join(dir, files[0])))).toEqual(wav);

    const log = readFileSync(path.join(dir, "collect.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
    expect(log.map(({ file, speaker, session, expected }) => ({ file, speaker, session, expected }))).toEqual([
      { file: files[0], speaker: 1, session: "k3x9q2", expected: "Aksel 11-4 Marius" },
      { file: files[1], speaker: 1, session: "k3x9q2", expected: "Aksel 11-4 Marius; Marius 12-10 Aksel" },
    ]);
  });

  it("numbers each new reader after the ones already in the folder", async () => {
    vi.stubEnv("PONGHUB_VOICE_CLIPS_DIR", dir);
    const file = async (session: string) => ((await save({ session, expected: "Ida 11-4 Siri" })).body as { file: string }).file;
    expect((await file("aaaa11")).slice(0, 3)).toBe("01-");
    expect((await file("bbbb22")).slice(0, 3)).toBe("02-");
    expect((await file("aaaa11")).slice(0, 3)).toBe("01-");
    expect((await file("cccc33")).slice(0, 3)).toBe("03-");
  });

  it("loses no clip when several arrive at once", async () => {
    vi.stubEnv("PONGHUB_VOICE_CLIPS_DIR", dir);
    const results = await Promise.all(
      [4, 5, 6, 7, 8].map((low) => save({ session: "ola123", expected: `Ida 11-${low} Siri` })),
    );
    expect(results.map((res) => res.status)).toEqual([200, 200, 200, 200, 200]);
    expect(Object.values(expectedJson()).sort()).toEqual(["Ida 11-4 Siri", "Ida 11-5 Siri", "Ida 11-6 Siri", "Ida 11-7 Siri", "Ida 11-8 Siri"]);
  });

  it("is not there unless a clips folder is set", async () => {
    const res = await save({ session: "ola123", expected: "Ida 11-4 Siri" });
    expect(res.status).toBe(404);
  });

  it("is not there on Vercel, even with a clips folder set", async () => {
    vi.stubEnv("PONGHUB_VOICE_CLIPS_DIR", dir);
    vi.stubEnv("VERCEL", "1");
    expect((await save({ session: "ola123", expected: "Ida 11-4 Siri" })).status).toBe(404);
    expect(existsSync(path.join(dir, "expected.json"))).toBe(false);
  });

  it.each([
    ["no expected result", { session: "ola123" }, wav, 400],
    ["no session", { expected: "Ida 11-4 Siri" }, wav, 400],
    ["a name as the session", { session: "Kari N.", expected: "Ida 11-4 Siri" }, wav, 400],
    ["a session with a path in it", { session: "../..", expected: "Ida 11-4 Siri" }, wav, 400],
    ["no audio", { session: "ola123", expected: "Ida 11-4 Siri" }, new Uint8Array(), 400],
    ["too much audio", { session: "ola123", expected: "Ida 11-4 Siri" }, new Uint8Array(2 * 1024 * 1024 + 1), 413],
  ])("rejects %s", async (_label, query, body, status) => {
    vi.stubEnv("PONGHUB_VOICE_CLIPS_DIR", dir);
    expect((await save(query, body)).status).toBe(status);
    expect(existsSync(path.join(dir, "expected.json"))).toBe(false);
  });
});
