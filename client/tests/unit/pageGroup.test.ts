import { afterEach, describe, expect, it, vi } from "vitest";
import { pageGroup } from "@/lib/server/pageGroup";
import { LEGACY_GROUP, groupRef } from "@/lib/server/groups";
import { NotFoundError } from "@/lib/server/errors";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// League pages per group (#266): which group a page shows, from its route params.
// The registry is replaced by one group, "scranton"; the accounts e2e runs the real one.

vi.mock("@/lib/server/routes/groupScope", () => ({
  groupBySlug: async (slug: string) => {
    if (slug === "office") return LEGACY_GROUP;
    if (slug === "scranton") return groupRef("k7f2");
    throw new NotFoundError("Group not found");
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

describe("pageGroup", () => {
  it("is the legacy league at the old URLs, toggle on or off", async () => {
    toggle("");
    expect(await pageGroup(Promise.resolve({}))).toBe(LEGACY_GROUP);
    expect(await pageGroup(undefined)).toBe(LEGACY_GROUP);
    toggle("true");
    expect(await pageGroup(Promise.resolve({ id: "7" }))).toBe(LEGACY_GROUP);
  });

  it("is a 404 for every group page while the toggle is off", async () => {
    toggle("");
    await expect(pageGroup(Promise.resolve({ group: "office" }))).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("is the legacy league at /group/office with the toggle on", async () => {
    toggle("true");
    expect(await pageGroup(Promise.resolve({ group: "office" }))).toBe(LEGACY_GROUP);
  });

  it("is the slug's group, and a 404 for an unknown slug", async () => {
    toggle("true");
    expect(await pageGroup(Promise.resolve({ group: "scranton", id: "3" }))).toEqual({ id: "k7f2", keyPrefix: "g:k7f2:" });
    await expect(pageGroup(Promise.resolve({ group: "stamford" }))).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});
