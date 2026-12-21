import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { login, request } from "./harness/api";
import { createLeague, signedUp, siteAdmin, type Browser } from "./harness/leagues";
import { inLeague } from "./harness/leagueRoutes";
import { addPlayers } from "./harness/scenario";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import type { Player } from "@/lib/types";

// Recording by voice inside a league (#301): /backend/league/<id>/voice and
// /voice/interpret are the legacy routes' twins. Azure is the one thing stubbed.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const transcription = (text: string) => json({ durationMilliseconds: 2000, combinedPhrases: [{ text }], phrases: [] });

const wav = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0]);
const audio = { "Content-Type": "audio/wav" };

let azure: ReturnType<typeof vi.fn>;
let admin: Browser;
let leagueId: string;
let inviteCode: string;
let ids: Record<string, number>;

async function addToLeague(who: Browser, names: string[]) {
  for (const name of names) await inLeague(leagueId, who).post("/backend/players", { name });
  const players = (await inLeague(leagueId, who).get<Player[]>("/backend/players")).body;
  return Object.fromEntries(players.map((player) => [player.name, player.id]));
}

/** Puts the fake Azure in front of fetch. After sign-ups: they check passwords over fetch too. */
const useAzure = (answer?: Response) => {
  if (answer) azure.mockResolvedValue(answer);
  vi.stubGlobal("fetch", azure);
};

beforeEach(async () => {
  azure = vi.fn();
  admin = await siteAdmin();
  ({ id: leagueId, inviteCode } = await createLeague(admin, { name: "Scranton" }));
  ids = await addToLeague(admin, ["Dwight", "Jim"]);
  vi.stubEnv("AZURE_SPEECH_ENDPOINT", "https://speech.example.com/");
  vi.stubEnv("AZURE_SPEECH_KEY", "speech-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a league's voice routes", () => {
  it("read a sentence against that league's players", async () => {
    const res = await inLeague(leagueId, admin).post("/backend/voice/interpret", { transcript: "Jim slo Dwight elleve seks" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      transcript: "Jim slo Dwight elleve seks",
      proposals: [{ winnerId: ids.Jim, loserId: ids.Dwight, winnerScore: 11, loserScore: 6, source: "rules" }],
      reason: null,
    });
  });

  it("never match a name from the legacy league or another league", async () => {
    const api = await login();
    await addPlayers(api, "Ida", "Aksel");
    const { id: otherId } = await createLeague(admin, { name: "Stamford" });
    await inLeague(otherId, admin).post("/backend/players", { name: "Pam" });

    for (const transcript of ["Ida slo Aksel 11-6", "Pam slo Jim 11-6"]) {
      const res = await inLeague(leagueId, admin).post("/backend/voice/interpret", { transcript });
      expect(res.body).toEqual({ transcript, proposals: [], reason: "players" });
    }
    // And the other way round: the legacy league doesn't know Jim.
    const legacy = await api.post("/backend/voice/interpret", { transcript: "Jim slo Dwight 11-6" });
    expect(legacy.body).toEqual({ transcript: "Jim slo Dwight 11-6", proposals: [], reason: "players" });
  });

  it("send only that league's names to speech-to-text as the phrase list", async () => {
    const api = await login();
    await addPlayers(api, "Ida", "Aksel");
    useAzure(transcription("Jim slo Dwight 11-4."));

    const res = await admin.send("POST", `/backend/league/${leagueId}/voice`, wav, audio);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      transcript: "Jim slo Dwight 11-4.",
      proposals: [{ winnerId: ids.Jim, loserId: ids.Dwight, winnerScore: 11, loserScore: 4, source: "rules" }],
      reason: null,
    });
    const form = (azure.mock.calls[0] as [string, RequestInit])[1].body as FormData;
    expect(JSON.parse(form.get("definition") as string).phraseList).toEqual({ phrases: ["Dwight", "Jim"] });
  });

  it("answer 503 when speech-to-text isn't set up", async () => {
    vi.stubEnv("AZURE_SPEECH_ENDPOINT", "");
    const res = await admin.send("POST", `/backend/league/${leagueId}/voice`, wav, audio);
    expect(res.status).toBe(503);
  });
});

describe("who may use a league's voice routes", () => {
  const paths = () => [`/backend/league/${leagueId}/voice`, `/backend/league/${leagueId}/voice/interpret`];
  /** Posts a recording or a sentence to `path` as `who`, or anonymously. */
  const post = (who: Browser | null, path: string) => {
    const interpret = path.endsWith("/interpret");
    const body = interpret ? { transcript: "Jim slo Dwight 11-6" } : wav;
    if (who) return who.send("POST", path, body, interpret ? {} : audio);
    return request("POST", path, { body, headers: interpret ? {} : audio });
  };

  it("turns away anonymous callers with 401", async () => {
    for (const path of paths()) expect((await post(null, path)).status).toBe(401);
  });

  it("lets a member record, and turns away someone from outside the league with 403", async () => {
    const member = await signedUp({ email: "pam@dunder.test", name: "Pam", inviteCode });
    const outsider = await signedUp({ email: "kevin@dunder.test", name: "Kevin" }, "203.0.113.31");
    useAzure(transcription("Jim slo Dwight 11-4."));
    for (const path of paths()) {
      expect((await post(member, path)).status).toBe(200);
      expect((await post(outsider, path)).status).toBe(403);
    }
  });

  it("answers 404 for an unknown league", async () => {
    for (const path of ["/backend/league/nope/voice", "/backend/league/nope/voice/interpret"]) {
      expect((await post(admin, path)).status).toBe(404);
    }
  });

  it("answers 404 while the accounts toggle is off", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    for (const path of paths()) expect((await post(admin, path)).status).toBe(404);
  });
});
