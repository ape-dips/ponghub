import { describe, expect, it } from "vitest";
import { LEGACY_GROUP, groupRef } from "@/lib/server/groups";

describe("group refs", () => {
  it("maps the legacy group onto today's unprefixed keys", () => {
    expect(LEGACY_GROUP).toEqual({ id: "legacy", keyPrefix: "" });
  });

  it("gives every other group its own g:<id>: namespace", () => {
    expect(groupRef("k7f2")).toEqual({ id: "k7f2", keyPrefix: "g:k7f2:" });
  });

  it("returns the legacy group for its id, so it can't get a second namespace", () => {
    expect(groupRef("legacy")).toBe(LEGACY_GROUP);
  });

  it.each(["", "a:b", "A1", "a b", "a/b", "-a", "x".repeat(41)])(
    "rejects %j as a group id, so no id can reach into another key",
    (id) => {
      expect(() => groupRef(id)).toThrow(`Invalid group id: ${JSON.stringify(id)}`);
    },
  );
});
