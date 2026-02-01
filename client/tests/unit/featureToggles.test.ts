import { describe, expect, it } from "vitest";
import { getNumericConfig } from "@/lib/featureToggles";

describe("feature toggles", () => {
  it("returns fallback when value is missing", () => {
    expect(getNumericConfig(undefined, 5)).toBe(5);
  });

  it("parses valid numeric strings", () => {
    expect(getNumericConfig("10", 3)).toBe(10);
    expect(getNumericConfig("0", 3)).toBe(0);
  });

  it("returns fallback for invalid values", () => {
    expect(getNumericConfig("-1", 7)).toBe(7);
    expect(getNumericConfig("abc", 7)).toBe(7);
  });
});
