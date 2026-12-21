import { describe, expect, it } from "vitest";
import { phoneShownKeys, yourRowKeys } from "@/lib/leaderboardYou";

const memberships = [
  { leagueId: "legacy", name: "Tromsø", role: "member" as const, playerId: 4 },
  { leagueId: "k7f2", name: "Harstad", role: "admin" as const, playerId: 9 },
  { leagueId: "zz99", name: "Narvik", role: "member" as const },
];

describe("yourRowKeys", () => {
  it("is nothing without an account", () => {
    expect(yourRowKeys(null, "legacy")).toEqual(new Set());
  });

  it("is the linked player of the league being shown", () => {
    expect(yourRowKeys(memberships, "legacy")).toEqual(new Set(["4"]));
    expect(yourRowKeys(memberships, "k7f2")).toEqual(new Set(["9"]));
  });

  it("is nothing in a league without a membership or without a linked player", () => {
    expect(yourRowKeys(memberships, "zz99")).toEqual(new Set());
    expect(yourRowKeys(memberships, "other")).toEqual(new Set());
  });

  it("is a row per league on the combined Leaderboard (null: every league), keyed with the league's id", () => {
    expect(yourRowKeys(memberships, null)).toEqual(new Set(["legacy/4", "k7f2/9"]));
  });
});

describe("phoneShownKeys", () => {
  const keys = Array.from({ length: 25 }, (_, i) => String(i + 1));

  it("is the top rows", () => {
    expect(phoneShownKeys(keys, new Set(), 10)).toEqual(new Set(keys.slice(0, 10)));
  });

  it("adds your row after the top rows when you are further down", () => {
    expect(phoneShownKeys(keys, new Set(["15"]), 10)).toEqual(new Set([...keys.slice(0, 10), "15"]));
  });

  it("adds nothing when you are in the top rows", () => {
    expect(phoneShownKeys(keys, new Set(["3"]), 10)).toEqual(new Set(keys.slice(0, 10)));
  });

  it("ignores a key that isn't a row", () => {
    expect(phoneShownKeys(keys, new Set(["99"]), 10)).toEqual(new Set(keys.slice(0, 10)));
  });

  it("adds every one of your rows", () => {
    expect(phoneShownKeys(keys, new Set(["12", "20"]), 10)).toEqual(new Set([...keys.slice(0, 10), "12", "20"]));
  });
});
