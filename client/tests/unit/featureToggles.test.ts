import { afterEach, describe, expect, it, vi } from "vitest";
import { getNumericConfig, isFeatureEnabled, getFeatureToggleSummary, resetFeatureToggleCache } from "@/lib/featureToggles";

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

describe("accounts toggle (#257)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetFeatureToggleCache();
  });

  it("is off unless NEXT_PUBLIC_TOGGLE_ACCOUNTS turns it on, so production keeps the shared code", () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", undefined);
    resetFeatureToggleCache();
    expect(isFeatureEnabled("accounts")).toBe(false);
  });

  it.each([
    ["true", true],
    ["1", true],
    ["off", false],
    ["nonsense", false],
  ])("reads NEXT_PUBLIC_TOGGLE_ACCOUNTS=%j as %j", (value, enabled) => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", value);
    resetFeatureToggleCache();
    expect(isFeatureEnabled("accounts")).toBe(enabled);
  });

  it("keeps All leagues as one table unless NEXT_PUBLIC_TOGGLE_GROUPED_LEADERBOARD turns grouping on (#426)", () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_GROUPED_LEADERBOARD", undefined);
    resetFeatureToggleCache();
    expect(isFeatureEnabled("groupedLeaderboard")).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_GROUPED_LEADERBOARD", "true");
    resetFeatureToggleCache();
    expect(isFeatureEnabled("groupedLeaderboard")).toBe(true);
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
