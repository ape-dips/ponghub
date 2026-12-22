import { describe, expect, it } from "vitest";
import { SHOW_ALL_COOKIE, readShowAll, showAllCookie } from "@/lib/leaderboardShowAll";

describe("the phone Leaderboard's Show all choice", () => {
  it("reads a saved choice from its cookie value, and anything else as closed", () => {
    expect(readShowAll("true")).toBe(true);
    expect(readShowAll("false")).toBe(false);
    expect(readShowAll(undefined)).toBe(false);
    expect(readShowAll("1")).toBe(false);
    expect(readShowAll("")).toBe(false);
  });

  it("writes the choice as a cookie for the whole site that lasts a year", () => {
    expect(showAllCookie(true)).toBe(`${SHOW_ALL_COOKIE}=true; path=/; max-age=31536000; samesite=lax`);
    expect(showAllCookie(false)).toBe(`${SHOW_ALL_COOKIE}=false; path=/; max-age=31536000; samesite=lax`);
  });

  it("reads back what it wrote", () => {
    for (const choice of [true, false]) {
      const value = showAllCookie(choice).split(";")[0].split("=")[1];
      expect(readShowAll(value)).toBe(choice);
    }
  });
});
