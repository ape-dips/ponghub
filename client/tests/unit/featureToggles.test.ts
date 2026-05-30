import { describe, expect, it } from "vitest";
import { getNumericConfig, isFeatureEnabled, getFeatureToggleSummary } from "@/lib/featureToggles";

describe("getNumericConfig", () => {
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

describe("isFeatureEnabled defaults", () => {
  it("leaderboardMatchTotals is disabled by default", () => {
    expect(isFeatureEnabled("leaderboardMatchTotals")).toBe(false);
  });

  it("placementRules is enabled by default", () => {
    expect(isFeatureEnabled("placementRules")).toBe(true);
  });

  it("headToHeadTab is enabled by default", () => {
    expect(isFeatureEnabled("headToHeadTab")).toBe(true);
  });
});

describe("getFeatureToggleSummary", () => {
  it("includes leaderboardMatchTotals as disabled", () => {
    const summary = getFeatureToggleSummary();
    const toggle = summary.find((t) => t.key === "leaderboardMatchTotals");
    expect(toggle).toBeDefined();
    expect(toggle?.enabled).toBe(false);
  });

  it("returns an entry for every known toggle", () => {
    const summary = getFeatureToggleSummary();
    const keys = summary.map((t) => t.key);
    expect(keys).toContain("placementRules");
    expect(keys).toContain("headToHeadTab");
    expect(keys).toContain("leaderboardMatchTotals");
  });
});
