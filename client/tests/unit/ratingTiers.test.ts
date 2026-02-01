import { describe, expect, it } from "vitest";
import { getRatingTier } from "@/lib/ratingTiers";

// Defaults: base 150, increment 100 (see config.ts)

describe("rating tiers", () => {
  it("returns Iron for ratings below base", () => {
    expect(getRatingTier(0).label).toBe("Iron");
    expect(getRatingTier(149).label).toBe("Iron");
  });

  it("returns Bronze at the second tier threshold", () => {
    expect(getRatingTier(250).label).toBe("Bronze");
  });

  it("returns Mythic for very high ratings", () => {
    expect(getRatingTier(9999).label).toBe("Mythic");
  });
});
