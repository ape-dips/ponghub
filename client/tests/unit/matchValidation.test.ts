import { describe, expect, it } from "vitest";
import { validateScores } from "@/features/matches/domain/matchRules";

describe("match validation", () => {
  it("rejects non-integer scores", () => {
    expect(validateScores(11.5, 9)).toBe("Scores must be whole numbers.");
  });

  it("rejects negative scores", () => {
    expect(validateScores(-1, 9)).toBe("Scores cannot be negative.");
  });

  it("rejects winner not ahead", () => {
    expect(validateScores(10, 10)).toBe("Winner must have a higher score.");
    expect(validateScores(9, 10)).toBe("Winner must have a higher score.");
  });

  it("requires minimum winning score", () => {
    expect(validateScores(10, 8)).toBe("Winning score must reach 11.");
  });

  it("requires win by two", () => {
    expect(validateScores(11, 10)).toBe("Must win by two.");
  });

  it("accepts valid scores", () => {
    expect(validateScores(11, 7)).toBeNull();
    expect(validateScores(12, 10)).toBeNull();
  });
});
