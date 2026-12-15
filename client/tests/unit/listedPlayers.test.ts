import { describe, expect, it } from "vitest";
import { freePlayerName, listedPlayers } from "@/lib/listedPlayers";

// Accounts linked to players (#332): a hidden player is left out of lists and
// pickers, and an account's player takes the account's name, numbered when taken.

const players = [
  { id: 1, name: "Nora" },
  { id: 2, name: "nora 2" },
  { id: 3, name: "Kari", hidden: true as const },
];

describe("listedPlayers", () => {
  it("leaves out hidden players and keeps the order", () => {
    expect(listedPlayers(players).map((p) => p.id)).toEqual([1, 2]);
  });
});

describe("freePlayerName", () => {
  it("keeps a name nobody has, trimmed", () => {
    expect(freePlayerName(players, "  Ola ")).toBe("Ola");
  });

  it("numbers a taken name past every number already taken, ignoring case", () => {
    expect(freePlayerName(players, "NORA")).toBe("NORA 3");
  });

  it("counts hidden players' names as taken", () => {
    expect(freePlayerName(players, "Kari")).toBe("Kari 2");
  });

  it("lets the player being renamed keep its own name", () => {
    expect(freePlayerName(players, "Nora", 1)).toBe("Nora");
  });
});
