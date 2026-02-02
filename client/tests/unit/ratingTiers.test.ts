import { describe, expect, it } from "vitest";
import { getRatingTier } from "@/lib/ratingTiers";
import type { MmrConfig } from "@/lib/types";

describe("rating tiers", () => {
  const mmrConfig: MmrConfig = {
    initialRating: 1000,
    baseCoefficient: 32,
    minMargin: 2,
    maxMargin: 11,
  };

  it("anchors Silver at the initial rating", () => {
    expect(getRatingTier(1000, mmrConfig).label).toBe("Silver");
  });

  it("uses default tiers when no config is provided", () => {
    expect(getRatingTier(400).label).toBe("Silver");
  });

  it("falls back when config values are invalid", () => {
    const invalidConfig = {
      initialRating: Number.NaN,
      baseCoefficient: Number.NaN,
      minMargin: 0,
      maxMargin: 0,
    } as MmrConfig;

    expect(getRatingTier(400, invalidConfig).label).toBe("Silver");
  });

  it("drops Bronze below the baseline", () => {
    expect(getRatingTier(936, mmrConfig).label).toBe("Bronze");
  });

  it("elevates Gold above the baseline", () => {
    expect(getRatingTier(1064, mmrConfig).label).toBe("Gold");
  });

  it("returns Mythic for very high ratings", () => {
    expect(getRatingTier(9999, mmrConfig).label).toBe("Mythic");
  });
});
