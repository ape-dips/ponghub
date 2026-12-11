import { describe, expect, it } from "vitest";
import { parseMatchUtterance } from "@/lib/voice/parseMatchUtterance";

const players = [
  { id: 1, name: "Aksel" },
  { id: 2, name: "Marius" },
  { id: 3, name: "Morten M" },
  { id: 4, name: "Morten K" },
  { id: 5, name: "Åse Solberg" },
  { id: 6, name: "Jørgen" },
];

const win = (winnerId: number, loserId: number, winnerScore: number, loserScore: number) => ({
  ok: true,
  proposal: { winnerId, loserId, winnerScore, loserScore },
});

describe("parseMatchUtterance", () => {
  it.each([
    ["Aksel slo Marius 11-6", win(1, 2, 11, 6)],
    ["Aksel slo Marius 11 6.", win(1, 2, 11, 6)],
    ["aksel slo marius elleve seks", win(1, 2, 11, 6)],
    ["Aksel vant mot Marius 11 mot 9", win(1, 2, 11, 9)],
    ["Aksel vant 11-9 over Marius", win(1, 2, 11, 9)],
    ["Marius tapte mot Aksel 6-11", win(1, 2, 11, 6)],
    ["Marius tapte mot Aksel elleve til seks", win(1, 2, 11, 6)],
    ["Aksel beat Marius 11-3", win(1, 2, 11, 3)],
    ["Aksel Marius 11-7", win(1, 2, 11, 7)],
    ["Aksel Marius 7-11", win(2, 1, 11, 7)],
    ["Aksel slo Marius tolv ti", win(1, 2, 12, 10)],
    ["Aksel slo Marius 15-13", win(1, 2, 15, 13)],
    ["Aksel slo Marius sju elleve", win(1, 2, 11, 7)],
    ["Aksel slo Marius elleve syv", win(1, 2, 11, 7)],
    ["Aksel slo Marius elleve åtte", win(1, 2, 11, 8)],
    ["Aksel slo Marius 11 null", win(1, 2, 11, 0)],
    ["Morten M slo Morten K 11-4", win(3, 4, 11, 4)],
    ["Ase Solberg slo Jørgen 11-5", win(5, 6, 11, 5)],
    ["Åse slo Jorgen 11-5", win(5, 6, 11, 5)],
    ["Jørgen ble slått av Aksel 11-2", win(1, 6, 11, 2)],
    // Heard on the office laptop: "elleve ni" run together.
    ["Eh, Jørgen pest slo Marius elveni.", win(6, 2, 11, 9)],
    ["Aksel slo Marius tolvti", win(1, 2, 12, 10)],
    // Office slang: "å nulle noen" is to win 11-0.
    ["Eh, hun Aksel nulla han Morten K.", win(1, 4, 11, 0)],
    ["Og så det beste, han Morten K ble nullet av hun Aksel.", win(1, 4, 11, 0)],
    ["Marius nullet Jørgen", win(2, 6, 11, 0)],
    ["Aksel nulla Marius elleve null", win(1, 2, 11, 0)],
  ])("%s", (transcript, expected) => {
    expect(parseMatchUtterance(transcript, players)).toEqual(expected);
  });

  it.each([
    ["Aksel slo 11-6", "players"],
    ["Aksel slo Aksel 11-6", "players"],
    ["Aksel slo Marius og Jørgen 11-6", "players"],
    ["Aksel og Marius spilte", "score"],
    ["Aksel slo Marius 11", "score"],
    ["Aksel slo Marius 11-9, 11-7", "score"],
    ["Aksel slo Marius 11-10", "invalid-score"],
    ["Aksel slo Marius 9-7", "invalid-score"],
    ["Aksel slo Marius 11-11", "invalid-score"],
    ["", "players"],
    ["Aksel slo Marius femti", "score"],
    // Words after the names may be a score it can't read, so that is left to the LLM, not 11-9.
    ["Aksel slo Marius elle", "score"],
    ["Aksel slo Marius i dag", "score"],
  ])("does not guess: %s", (transcript, reason) => {
    expect(parseMatchUtterance(transcript, players)).toEqual({ ok: false, reason });
  });

  // Two players are called Morten: a bare "Morten" is proposed, and the user picks which one.
  it.each([
    ["Morten slo Aksel 11-6", { winnerId: 0, loserId: 1, winnerScore: 11, loserScore: 6, choices: { winner: [3, 4] } }],
    ["Eh, hun Aksel nulla han Morten.", { winnerId: 1, loserId: 0, winnerScore: 11, loserScore: 0, choices: { loser: [3, 4] } }],
    ["Morten M slo Morten 11-4", { winnerId: 3, loserId: 4, winnerScore: 11, loserScore: 4 }],
  ])("asks which player a shared first name meant: %s", (transcript, proposal) => {
    expect(parseMatchUtterance(transcript, players)).toEqual({ ok: true, proposal });
  });

  // When nobody remembers the score, the office records 11-9.
  it.each([
    ["Aksel slo Marius", win(1, 2, 11, 9)],
    ["Marius tapte mot Aksel", win(1, 2, 11, 9)],
    ["Aksel ble slått av Marius", win(2, 1, 11, 9)],
  ])("records 11-9 when no score is said: %s", (transcript, expected) => {
    expect(parseMatchUtterance(transcript, players)).toEqual(expected);
  });

  it("does not read the article 'en' as a score of one", () => {
    expect(parseMatchUtterance("Aksel vant en kamp mot Marius 11-6", players)).toEqual(win(1, 2, 11, 6));
  });
});
