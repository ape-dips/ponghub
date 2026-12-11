import { describe, expect, it } from "vitest";
import { nameHeardIn, playerHeardIn, spokenNumbers } from "@/lib/voice/heardInSentence";

// Transcripts are what Azure nb-NO heard from Norwegian voices reading results.
describe("nameHeardIn", () => {
  it.each([
    ["Christian", "Kristian slo Kristoffer 11 5."],
    ["Kaja", "Kaia slo Ingrid 14. 12."],
    ["Morten M", "Morten m. slo Morten k. 11 8."],
    ["Aksel", "Axel slo Ida 11-6"],
    ["Kristoffer", "Siri tapte for Christoffer 7 11"],
    ["Åse Solberg", "Ase slo Jorgen 11-5"],
    ["Jørgen", "Ase slo Jorgen 11-5"],
    ["Ida", "Aksel slo ida 11. 6."],
  ])("hears %s in “%s”", (name, transcript) => {
    expect(nameHeardIn(name, transcript)).toBe(true);
  });

  it.each([
    ["Jørgen", "Siri, knuste Bjørn 11 2."],
    ["Aksel", "Mette vant over Tobias 11. 4."],
    ["Stian", "Kristoffer ble slått av Kristian 12. 10."],
    ["Jørgen Solberg", "Ida knuste grid 11 2."],
    ["", "Ida slo Aksel 11-6"],
  ])("does not hear %s in “%s”", (name, transcript) => {
    expect(nameHeardIn(name, transcript)).toBe(false);
  });
});

describe("playerHeardIn", () => {
  const roster = ["Morten M", "Morten K", "Ingrid", "Aksel"];

  it.each([
    ["Morten K", "Eh, hun Ingrid nulla han Morten K."],
    ["Morten M", "Eh, han Morten Myrland slo han Morten Claudius 11-8."],
    ["Morten K", "Eh, han Morten Myrland slo han Morten Claudius 11-8."],
    ["Morten M", "Morten Emm slo Aksel 11-4"],
    ["Morten M", "Morten m. slo Morten k. 11 8."],
    ["Morten K", "Tobias 11, Morten Knut 1."],
    ["Ingrid", "Eh, hun Ingrid nulla han Morten."],
  ])("hears %s in “%s”", (name, transcript) => {
    expect(playerHeardIn(name, transcript, roster)).toBe(true);
  });

  it.each([
    ["Morten M", "Eh, hun Ingrid nulla han Morten."],
    ["Morten K", "Morten slo Aksel 11-4"],
    ["Morten M", "Ingrid slo Aksel 11-4"],
    // A word that happens to start with the initial doesn't tell them apart.
    ["Morten M", "Siri slo Morten med 11-3."],
    ["Morten M", "Siri tapte mot Morten mange ganger"],
    ["Morten K", "Siri slo Morten, kampen endte 11-3"],
  ])("does not hear %s in “%s”: two players are called Morten", (name, transcript) => {
    expect(playerHeardIn(name, transcript, roster)).toBe(false);
  });
});

describe("spokenNumbers", () => {
  it.each([
    ["Kristoffer ble slått av Kristian 12. 10.", [12, 10]],
    ["Axel knuste Ida elleve åtte", [11, 8]],
    ["Aksel vant en kamp mot Marius sju elleve", [7, 11]],
    ["Jørgen pest slo Marius elveni.", [11, 9]],
    ["Hun Ingrid nulla han Morten K.", [11, 0]],
    ["Aksel nulla Marius, og så slo Marius Aksel elleve fire", [11, 4, 11, 0]],
    // MAI-Transcribe writes "nulla" as "null av".
    ["Aksel ble tydeligvis null av å mette.", [11, 0]],
    ["Hun Kaja null av hun Siri", [11, 0]],
  ])("reads the numbers in “%s”", (transcript, numbers) => {
    expect(spokenNumbers(transcript)).toEqual(numbers);
  });
});
