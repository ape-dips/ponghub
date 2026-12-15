import { afterEach, describe, expect, it, vi } from "vitest";
import { pageLeague } from "@/lib/server/pageLeague";
import { LEGACY_GROUP, groupRef } from "@/lib/server/groups";
import { NotFoundError } from "@/lib/server/errors";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// League pages per league (#266, #323): which league a page shows, from its route
// params. The registry is replaced by one league, "k7f2"; the accounts e2e runs the real one.

vi.mock("@/lib/server/routes/leagueScope", () => ({
  leagueById: async (id: string) => {
    if (id === "legacy") return LEGACY_GROUP;
    if (id === "k7f2") return groupRef("k7f2");
    throw new NotFoundError("League not found");
  },
}));

const toggle = (value: string) => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", value);
  resetFeatureToggleCache();
};

afterEach(() => {
  vi.unstubAllEnvs();
  resetFeatureToggleCache();
});

describe("pageLeague", () => {
  it("is the legacy league at the old URLs, toggle on or off", async () => {
    toggle("");
    expect(await pageLeague(Promise.resolve({}))).toBe(LEGACY_GROUP);
    expect(await pageLeague(undefined)).toBe(LEGACY_GROUP);
    toggle("true");
    expect(await pageLeague(Promise.resolve({ id: "7" }))).toBe(LEGACY_GROUP);
  });

  it("is a 404 for every league page while the toggle is off", async () => {
    toggle("");
    await expect(pageLeague(Promise.resolve({ league: "legacy" }))).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("is the legacy league at /league/legacy with the toggle on", async () => {
    toggle("true");
    expect(await pageLeague(Promise.resolve({ league: "legacy" }))).toBe(LEGACY_GROUP);
  });

  it("is the league with the id in the URL, and a 404 for an unknown id", async () => {
    toggle("true");
    expect(await pageLeague(Promise.resolve({ league: "k7f2", id: "3" }))).toEqual({ id: "k7f2", keyPrefix: "g:k7f2:" });
    await expect(pageLeague(Promise.resolve({ league: "zz99" }))).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});
